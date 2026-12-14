// viem decodes log args as untyped records; every field is read against the frozen ABI in `abi.ts`
/* oxlint-disable typescript/no-unsafe-type-assertion */
import type { Log } from "viem";
import { parseEventLogs } from "viem";

import { passVouchEscrowAbi } from "./abi";
import type { Address, EscrowEvent, EscrowLog, Hex32, OnchainDeal } from "./adapter";

type RawDeal = Record<string, unknown>;

/** Maps the viem-decoded `Deal` struct (bigint `uint64`/`uint128`) to the adapter's `OnchainDeal`. */
export function toOnchainDeal(raw: RawDeal): OnchainDeal {
  const num = (key: string) => Number(raw[key]);
  return {
    seller: (raw.seller as string).toLowerCase() as Address,
    buyer: (raw.buyer as string).toLowerCase() as Address,
    amount: raw.amount as bigint,
    fee: raw.fee as bigint,
    provider: num("provider"),
    state: num("state"),
    reason: num("reason"),
    eventDay: num("eventDay"),
    openedAt: num("openedAt"),
    fundedAt: num("fundedAt"),
    transferWindowEndsAt: num("transferWindowEndsAt"),
    transferMarkedAt: num("transferMarkedAt"),
    inspectWindowEndsAt: num("inspectWindowEndsAt"),
    claimInitiatedAt: num("claimInitiatedAt"),
    claimWindowEndsAt: num("claimWindowEndsAt"),
    claimEmailAt: num("claimEmailAt"),
    resolvedAt: num("resolvedAt"),
    ref: raw.ref as Hex32,
    seatHash: raw.seatHash as Hex32,
    eventKeyHash: raw.eventKeyHash as Hex32,
    listingNullifier: raw.listingNullifier as Hex32,
    sellerNameHintHash: raw.sellerNameHintHash as Hex32,
    buyerEmailCommitment: raw.buyerEmailCommitment as Hex32,
    recipientHintHash: raw.recipientHintHash as Hex32,
    claimAcceptNullifier: raw.claimAcceptNullifier as Hex32,
  };
}

const lower = (value: string) => value.toLowerCase() as Address;

type DecodedLog = ReturnType<typeof parseEventLogs<typeof passVouchEscrowAbi>>[number];

/** Returns `null` for events the projection ignores (`Withdrawn`, `FeeRecipientUpdated`, ...). */
export function toEscrowEvent(log: DecodedLog): EscrowEvent | null {
  const args = (log as unknown as { args: Record<string, unknown> }).args;
  const dealId = args.dealId as Hex32;
  switch (log.eventName) {
    case "DealOpened":
      return {
        name: "DealOpened",
        dealId,
        seller: lower(args.seller as string),
        ref: args.ref as Hex32,
        provider: Number(args.provider),
        amount: args.amount as bigint,
        fee: args.fee as bigint,
        seatHash: args.seatHash as Hex32,
        eventKeyHash: args.eventKeyHash as Hex32,
        listingNullifier: args.listingNullifier as Hex32,
        eventDay: Number(args.eventDay),
      };
    case "DealFunded":
      return {
        name: "DealFunded",
        dealId,
        buyer: lower(args.buyer as string),
        buyerEmailCommitment: args.buyerEmailCommitment as Hex32,
        recipientHintHash: args.recipientHintHash as Hex32,
        fundedAt: Number(args.fundedAt),
        transferWindowEndsAt: Number(args.transferWindowEndsAt),
      };
    case "TransferMarked":
      return {
        name: "TransferMarked",
        dealId,
        transferMarkedAt: Number(args.transferMarkedAt),
        inspectWindowEndsAt: Number(args.inspectWindowEndsAt),
      };
    case "ClaimInitiated":
      return {
        name: "ClaimInitiated",
        dealId,
        acceptNullifier: args.acceptNullifier as Hex32,
        emailTimestamp: Number(args.emailTimestamp),
        claimInitiatedAt: Number(args.claimInitiatedAt),
        claimWindowEndsAt: Number(args.claimWindowEndsAt),
      };
    case "DisputeProven":
      return {
        name: "DisputeProven",
        dealId,
        acceptNullifier: args.acceptNullifier as Hex32,
        provedSeatHashes: [...(args.provedSeatHashes as Hex32[])],
      };
    case "DealResolved":
      return {
        name: "DealResolved",
        dealId,
        state: Number(args.state) as 5 | 6 | 7,
        reason: Number(args.reason) as 1 | 2 | 3 | 4 | 5 | 6 | 7,
        sellerAmount: args.sellerAmount as bigint,
        feeAmount: args.feeAmount as bigint,
        buyerAmount: args.buyerAmount as bigint,
        resolvedAt: Number(args.resolvedAt),
      };
    case "PayoutDeferred":
      return {
        name: "PayoutDeferred",
        dealId,
        recipient: lower(args.recipient as string),
        amount: args.amount as bigint,
      };
    default:
      return null;
  }
}

/**
 * Decodes escrow logs from raw receipt or `eth_getLogs` entries, keeping chain position and block
 * time.
 */
export function decodeEscrowLogs(
  rawLogs: Log[],
  blockTimestamps: ReadonlyMap<bigint, number>,
): EscrowLog[] {
  const decoded = parseEventLogs({ abi: passVouchEscrowAbi, logs: rawLogs });
  const result: EscrowLog[] = [];
  for (const log of decoded) {
    const event = toEscrowEvent(log);
    if (!event || log.blockNumber === null || log.transactionHash === null || log.logIndex === null)
      continue;
    result.push({
      ...event,
      txHash: log.transactionHash as Hex32,
      logIndex: log.logIndex,
      blockNumber: log.blockNumber,
      blockTimestamp: blockTimestamps.get(log.blockNumber) ?? 0,
    });
  }
  return result;
}
