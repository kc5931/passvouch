// one adapter class mirroring every escrow function
/* oxlint-disable max-lines */
import { Temporal } from "temporal-polyfill";
import { keccak256, stringToHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

import type { Db } from "../../../db";
import {
  acceptNullifier,
  buyerEmailCommitment,
  computeDealId,
  listingNullifier,
} from "../../../shared/commitments";
import type { ChainScope } from "../../../shared/commitments";
import { TIMER_PROFILES } from "../../../shared/deal-status";
import { PROOF_KIND, EscrowRevertError } from "../adapter";
import type {
  Actor,
  Address,
  EscrowAdapter,
  EscrowEvent,
  EscrowLog,
  Hex,
  Hex32,
  OnchainDeal,
  TimerConfig,
  TxOutcome,
  UserId,
  WalletProvider,
} from "../adapter";
import { asAddress, asHex32 } from "../brands";
import { devAttesterKey, verifyAttestation } from "../claim";
import type { VerifyOutcome } from "../claim";
import { mint, step } from "./escrow-machine";
import type { Call, MachineContext, MachineState } from "./escrow-machine";
import { commitBlock, fromJsonSafe, loadSnapshot, readChainHead, readLogs } from "./store";

export const SIM_CHAIN_ID = 31337;
export const SIM_ESCROW_ADDRESS = asAddress("0x0000000000000000000000000000000000005056");
export const SIM_FEE_RECIPIENT = asAddress("0x000000000000000000000000000000000000fee5");

/** Time source for the simulated chain, in whole seconds. Tests inject a manual clock. */
export interface SimClock {
  now(): number;
}

export class SystemSimClock implements SimClock {
  now(): number {
    return Math.floor(Temporal.Now.instant().epochMilliseconds / 1000);
  }
}

export class ManualSimClock implements SimClock {
  constructor(private seconds: number) {}

  now(): number {
    return this.seconds;
  }

  advance(seconds: number): number {
    this.seconds += seconds;
    return this.seconds;
  }

  set(seconds: number): void {
    this.seconds = seconds;
  }
}

export interface SimulatorConfig {
  db: Db;
  clock?: SimClock;
  timers?: TimerConfig;
  attesterKey?: Hex;
  feeRecipient?: Address;
}

export function simWalletAddress(userId: string): Address {
  const hash = keccak256(stringToHex(`PassVouch.SimWallet.v1|${userId}`));
  return asAddress(`0x${hash.slice(-40)}`);
}

export function simTxHash(blockNumber: number): Hex32 {
  return asHex32(keccak256(stringToHex(`PassVouch.SimTx.v1|${blockNumber}`)));
}

function normalizeAddress(address: Address): Address {
  return asAddress(address);
}

/**
 * Deterministic `EscrowAdapter` over the pure machine, persisted in the `sim_*` tables. One tx per
 * block.
 */
export class LocalSimulatorEscrowAdapter implements EscrowAdapter, WalletProvider {
  readonly kind = "local-simulator" as const;
  readonly chainId = SIM_CHAIN_ID;
  readonly escrowAddress = SIM_ESCROW_ADDRESS;
  readonly wallets: WalletProvider = this;
  readonly clock: SimClock;
  private readonly db: Db;
  private readonly timers: TimerConfig;
  private readonly attester: Address;
  private readonly context: MachineContext;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(config: SimulatorConfig) {
    this.db = config.db;
    this.clock = config.clock ?? new SystemSimClock();
    this.timers = config.timers ?? TIMER_PROFILES.demo;
    this.attester = asAddress(privateKeyToAccount(config.attesterKey ?? devAttesterKey()).address);
    this.context = {
      chainId: SIM_CHAIN_ID,
      escrowAddress: SIM_ESCROW_ADDRESS,
      timers: this.timers,
      feeRecipient: config.feeRecipient ?? SIM_FEE_RECIPIENT,
    };
  }

  private get scope(): ChainScope {
    return { chainId: this.chainId, escrowAddress: this.escrowAddress };
  }

  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  async timerConfig(): Promise<TimerConfig> {
    return this.timers;
  }

  computeDealId(seller: Address, ref: Hex32): Hex32 {
    return computeDealId(this.scope, normalizeAddress(seller), ref);
  }

  buyerEmailCommitment(dealId: Hex32, buyerEmailHash: Hex32): Hex32 {
    return buyerEmailCommitment(this.scope, dealId, buyerEmailHash);
  }

  listingNullifier(seatHash: Hex32, ownerEmailHash: Hex32): Hex32 {
    return listingNullifier(this.scope, seatHash, ownerEmailHash);
  }

  acceptNullifier(emailNullifier: Hex32): Hex32 {
    return acceptNullifier(this.scope, emailNullifier);
  }

  async ensureWallet(userId: UserId) {
    return {
      address: simWalletAddress(userId),
      kind: "simulated" as const,
      providerAccountRef: null,
    };
  }

  async getTokenBalance(address: Address): Promise<bigint> {
    const { state } = await loadSnapshot(this.db);
    return state.balances[normalizeAddress(address)] ?? 0n;
  }

  mintTestFunds(to: Address, units: bigint): Promise<TxOutcome> {
    return this.mine((state) => ({ state: mint(state, normalizeAddress(to), units), events: [] }));
  }

  private mine(
    produce: (
      state: MachineState,
      nowSeconds: number,
    ) => { state: MachineState; events: EscrowEvent[] },
  ): Promise<TxOutcome> {
    return this.serialize(async () => {
      const snapshot = await loadSnapshot(this.db);
      const nowSeconds = this.clock.now();
      const { state, events } = produce(snapshot.state, nowSeconds);
      const blockNumber = snapshot.blockNumber + 1;
      const txHash = simTxHash(blockNumber);
      await commitBlock(this.db, {
        before: snapshot.state,
        after: state,
        blockNumber,
        txHash,
        timestamp: nowSeconds,
        events,
      });
      const logs: EscrowLog[] = [];
      for (const [logIndex, event] of events.entries())
        logs.push({
          ...event,
          txHash,
          logIndex,
          blockNumber: BigInt(blockNumber),
          blockTimestamp: nowSeconds,
        });
      return { txHash, blockNumber: BigInt(blockNumber), logs };
    });
  }

  private transact(call: Call): Promise<TxOutcome> {
    return this.mine((state, nowSeconds) => {
      const result = step(state, call, this.context, nowSeconds);
      if (!result.ok) throw new EscrowRevertError(result.revert, result.args);
      return { state: result.state, events: result.events };
    });
  }

  private verify(proof: Hex, expectedKind: number): Promise<VerifyOutcome> {
    return verifyAttestation(proof, expectedKind, {
      chainId: this.chainId,
      verifier: this.escrowAddress,
      attester: this.attester,
      nowSeconds: this.clock.now(),
    });
  }

  async openDeal(
    actor: Actor,
    p: { ref: Hex32; amount: bigint; proof: Hex; transferWindowSeconds?: number },
  ) {
    const verified = await this.verify(p.proof, PROOF_KIND.ListingReceipt);
    return this.transact({
      name: "openDeal",
      caller: normalizeAddress(actor.address),
      ref: p.ref,
      amount: p.amount,
      verified,
      ...(p.transferWindowSeconds === undefined
        ? {}
        : { transferWindowSeconds: p.transferWindowSeconds }),
    });
  }

  fund(
    actor: Actor,
    p: { dealId: Hex32; amount: bigint; buyerEmailCommitment: Hex32; recipientHintHash: Hex32 },
  ) {
    return this.transact({
      name: "fund",
      caller: normalizeAddress(actor.address),
      dealId: p.dealId,
      buyerEmailCommitment: p.buyerEmailCommitment,
      recipientHintHash: p.recipientHintHash,
    });
  }

  markTransferred(actor: Actor, dealId: Hex32) {
    return this.transact({
      name: "markTransferred",
      caller: normalizeAddress(actor.address),
      dealId,
    });
  }

  confirmReceived(actor: Actor, dealId: Hex32) {
    return this.transact({
      name: "confirmReceived",
      caller: normalizeAddress(actor.address),
      dealId,
    });
  }

  async claimWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }) {
    const verified = await this.verify(p.proof, PROOF_KIND.SellerTransferAccepted);
    return this.transact({
      name: "claimWithProof",
      caller: normalizeAddress(actor.address),
      dealId: p.dealId,
      verified,
    });
  }

  async disputeWithProof(actor: Actor, p: { dealId: Hex32; proof: Hex }) {
    const verified = await this.verify(p.proof, PROOF_KIND.BuyerTransferAccepted);
    return this.transact({
      name: "disputeWithProof",
      caller: normalizeAddress(actor.address),
      dealId: p.dealId,
      verified,
    });
  }

  cancelListing(actor: Actor, dealId: Hex32) {
    return this.transact({
      name: "cancelListing",
      caller: normalizeAddress(actor.address),
      dealId,
    });
  }

  refundBuyer(actor: Actor, dealId: Hex32) {
    return this.transact({ name: "refundBuyer", caller: normalizeAddress(actor.address), dealId });
  }

  finalizeClaim(dealId: Hex32) {
    return this.transact({ name: "finalizeClaim", caller: this.escrowAddress, dealId });
  }

  refundExpired(dealId: Hex32) {
    return this.transact({ name: "refundExpired", caller: this.escrowAddress, dealId });
  }

  withdraw(actor: Actor) {
    return this.transact({ name: "withdraw", caller: normalizeAddress(actor.address) });
  }

  async getDeal(dealId: Hex32): Promise<OnchainDeal | null> {
    const { state } = await loadSnapshot(this.db);
    const deal = state.deals[dealId];
    return deal ? fromJsonSafe<OnchainDeal>(deal) : null;
  }

  async getLogs(fromBlock: bigint, toBlock: bigint | "latest") {
    const head = await readChainHead(this.db);
    const upper = toBlock === "latest" ? head : Math.min(Number(toBlock), head);
    const logs = upper < Number(fromBlock) ? [] : await readLogs(this.db, Number(fromBlock), upper);
    return { logs, toBlock: BigInt(upper) };
  }

  async headBlock(): Promise<bigint> {
    return BigInt(await readChainHead(this.db));
  }

  async now(): Promise<number> {
    return this.clock.now();
  }
}
