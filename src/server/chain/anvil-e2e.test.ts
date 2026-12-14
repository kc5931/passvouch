// real EVM end-to-end scenarios share one spawned Anvil node and a sequential setup
/* oxlint-disable max-lines, max-lines-per-function, eslint/no-await-in-loop */
import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { ORPCError } from "@orpc/client";
import { createRouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  decodeFunctionData,
  http,
  keccak256,
  parseAbi,
  stringToHex,
} from "viem";
import type { PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { schema } from "../../db";
import { createTestDb } from "../../db/test-db";
import { verifyDkim } from "../../lib/zkemail/dkim";
import { buildFixtureSet, AGREED_SEAT, FIXTURE_EVENT } from "../../lib/zkemail/fixtures";
import type { FixtureSet } from "../../lib/zkemail/fixtures";
import { listingReceiptMessage } from "../../lib/zkemail/samples";
import { signMessage } from "../../lib/zkemail/signer";
import type { EmailKindName } from "../../lib/zkemail/types";
import type { RequestContext } from "../../orpc/context";
import { router } from "../../orpc/router";
import {
  BUYER_TRANSFER_EMAIL,
  MemoryKv,
  PRICE_CENTS,
  RecordingPublisher,
  emlInput,
} from "../../orpc/test-harness";
import type { TestClient } from "../../orpc/test-harness";
import { centsToUnits } from "../../shared/deal-status";
import { FAUCET_AMOUNT_CENTS } from "../../shared/schemas";
import { actorFor } from "../deals/common";
import type { SessionUser } from "../deals/common";
import { runKeeper, sweepKeeper } from "../deals/keeper";
import { ingestEmail } from "../email/pipeline";
import type { PassVouchEnv } from "../env";
import { createServices } from "../services";
import type { Services } from "../services";
import { passVouchEscrowAbi, testUsdAbi } from "./abi";
import {
  DEAL_STATE_NAMES,
  EscrowRevertError,
  PROOF_KIND,
  RESOLUTION_REASON_NAMES,
} from "./adapter";
import type { Address, Hex, Hex32 } from "./adapter";
import { asAddress, asHex32 } from "./brands";
import { JsonRpcEscrowAdapter } from "./evm-rpc";

const run = promisify(execFile);

const ANVIL = join(homedir(), ".foundry/bin/anvil");
const FORGE = join(homedir(), ".foundry/bin/forge");
const CONTRACTS_DIR = join(import.meta.dirname, "../../../contracts");
const FORGE_SCRATCH = join(import.meta.dirname, "../../../.scratch/anvil-forge");
const DEPLOYMENT_FILE = join(CONTRACTS_DIR, "deployments/31337.json");
const TOOLS_PRESENT = existsSync(ANVIL) && existsSync(FORGE);

/** Anvil's first well-known development account, the deployer, DKIM registry owner and attester. */
const DEPLOYER_KEY: Hex = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const FEE_RECIPIENT = asAddress("0x000000000000000000000000000000000000fee5");
/** The fixture set is signed at chain time, so the chain starts before the fixture event day. */
const GENESIS_TIMESTAMP = 1_777_000_000;

const registryAbi = parseAbi([
  "function setDKIMPublicKeyHash(string domainName, bytes32 publicKeyHash)",
  "function isDKIMPublicKeyHashValid(string domainName, bytes32 publicKeyHash) view returns (bool)",
]);

const PRICE_UNITS = centsToUnits(PRICE_CENTS);
const FEE_UNITS = PRICE_UNITS / 100n;
const SELLER_UNITS = PRICE_UNITS - FEE_UNITS;
const FAUCET_UNITS = centsToUnits(FAUCET_AMOUNT_CENTS);

interface Deployment {
  rpcUrl: string;
  escrow: Address;
  verifier: Address;
  registry: Address;
  token: Address;
}

let anvil: ChildProcess | null = null;
let deployment: Deployment;
let publicClient: PublicClient;
let nodeControl: ReturnType<typeof createTestClient>;
let snapshotId: Hex | null = null;
const evidenceTotals = { transactions: 0, gas: 0n };

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("no ephemeral port"));
      });
    });
  });
}

async function waitForRpc(rpcUrl: string): Promise<void> {
  const probe = createPublicClient({ chain: foundry, transport: http(rpcUrl) });
  for (let attempt = 0; attempt < 100; attempt++) {
    const alive = await probe.getChainId().then(
      () => true,
      () => false,
    );
    if (alive) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("anvil did not start");
}

function stopAnvil(signal: NodeJS.Signals = "SIGKILL"): void {
  if (anvil?.exitCode === null) anvil.kill(signal);
}

async function startAnvil(): Promise<string> {
  const port = await freePort();
  anvil = spawn(
    ANVIL,
    ["--port", String(port), "--timestamp", String(GENESIS_TIMESTAMP), "--silent"],
    {
      stdio: "ignore",
    },
  );
  process.once("exit", () => stopAnvil());
  const rpcUrl = `http://127.0.0.1:${port}`;
  await waitForRpc(rpcUrl);
  return rpcUrl;
}

function logged(output: string, name: string): Address {
  const match = new RegExp(`^\\s*${name}\\s+(0x[0-9a-fA-F]{40})`, "m").exec(output);
  if (!match?.[1]) throw new Error(`forge output has no ${name}:\n${output}`);
  return asAddress(match[1]);
}

/** Runs the real `Deploy.s.sol` with demo timers: registry, attested verifier, `TestUSD`, escrow. */
async function deployContracts(rpcUrl: string): Promise<Deployment> {
  const deploymentFileExisted = existsSync(DEPLOYMENT_FILE);
  try {
    const { stdout } = await run(
      FORGE,
      [
        "script",
        "script/Deploy.s.sol:Deploy",
        "--rpc-url",
        rpcUrl,
        "--broadcast",
        "--private-key",
        DEPLOYER_KEY,
        "--out",
        join(FORGE_SCRATCH, "out"),
        "--cache-path",
        join(FORGE_SCRATCH, "cache"),
      ],
      {
        cwd: CONTRACTS_DIR,
        env: { ...process.env, TIMER_PROFILE: "demo", FEE_RECIPIENT },
        maxBuffer: 32 * 1024 * 1024,
        timeout: 540_000,
      },
    );
    return {
      rpcUrl,
      escrow: logged(stdout, "escrow"),
      verifier: logged(stdout, "verifier"),
      registry: logged(stdout, "dkimRegistry"),
      token: logged(stdout, "token"),
    };
  } finally {
    if (!deploymentFileExisted) rmSync(DEPLOYMENT_FILE, { force: true });
  }
}

const deployerWallet = () =>
  createWalletClient({
    account: privateKeyToAccount(DEPLOYER_KEY),
    chain: foundry,
    transport: http(deployment.rpcUrl),
  });

async function registerDkimKeys(fixtures: FixtureSet): Promise<void> {
  const dkim = await verifyDkim(fixtures.emls.ticketmasterReceipt, { resolver: fixtures.resolver });
  if (!dkim.ok) throw new Error("fixture DKIM did not verify");
  const hash = await deployerWallet().writeContract({
    address: deployment.registry,
    abi: registryAbi,
    functionName: "setDKIMPublicKeyHash",
    args: [dkim.domain, dkim.publicKeyHash],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  expect(
    await publicClient.readContract({
      address: deployment.registry,
      abi: registryAbi,
      functionName: "isDKIMPublicKeyHashValid",
      args: [dkim.domain, dkim.publicKeyHash],
    }),
  ).toBe(true);
}

function labelOf(address: string | null): string {
  const target = address?.toLowerCase();
  if (target === deployment.escrow.toLowerCase()) return "PassVouchEscrow";
  if (target === deployment.token.toLowerCase()) return "TestUSD";
  if (target === deployment.registry.toLowerCase()) return "DKIMRegistry";
  return "EOA";
}

function functionOf(input: Hex): string {
  if (input === "0x") return "ETH gas top-up";
  for (const abi of [passVouchEscrowAbi, testUsdAbi, registryAbi])
    try {
      return decodeFunctionData({ abi, data: input }).functionName;
    } catch {
      continue;
    }
  return input.slice(0, 10);
}

/** Prints every transaction mined since `fromBlock` with its real gas use. */
async function printEvidence(label: string, fromBlock: bigint): Promise<void> {
  const head = await publicClient.getBlockNumber({ cacheTime: 0 });
  const lines: string[] = [];
  for (let number = fromBlock + 1n; number <= head; number++) {
    const block = await publicClient.getBlock({ blockNumber: number, includeTransactions: true });
    for (const tx of block.transactions) {
      const receipt = await publicClient.getTransactionReceipt({ hash: tx.hash });
      evidenceTotals.transactions++;
      evidenceTotals.gas += receipt.gasUsed;
      lines.push(
        `  block ${number} ts ${block.timestamp} ${labelOf(tx.to)}.${functionOf(tx.input)} gas ${receipt.gasUsed} ${receipt.status} ${tx.hash}`,
      );
    }
  }
  console.info(`[anvil] ${label}: ${lines.length} transactions\n${lines.join("\n")}`);
}

async function advanceTo(timestamp: number): Promise<void> {
  const latest = Number((await publicClient.getBlock()).timestamp);
  await nodeControl.increaseTime({ seconds: Math.max(timestamp - latest, 1) });
  await nodeControl.mine({ blocks: 1 });
}

const tokenBalance = (address: string): Promise<bigint> =>
  publicClient.readContract({
    address: deployment.token,
    abi: testUsdAbi,
    functionName: "balanceOf",
    args: [asAddress(address)],
  });

const chainDeal = (id: string) =>
  publicClient.readContract({
    address: deployment.escrow,
    abi: passVouchEscrowAbi,
    functionName: "getDeal",
    args: [asHex32(id)],
  });

async function rejects(promise: Promise<unknown>): Promise<{ code: string; data?: unknown }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ORPCError) return { code: error.code, data: error.data };
    throw error;
  }
  throw new Error("expected the call to fail");
}

async function revertOf(promise: Promise<unknown>): Promise<EscrowRevertError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof EscrowRevertError) return error;
    throw error;
  }
  throw new Error("expected the transaction to revert");
}

interface Scene {
  fixtures: FixtureSet;
  services: Services;
  adapter: JsonRpcEscrowAdapter;
  seller: SessionUser;
  buyer: SessionUser;
  sellerApi: TestClient;
  buyerApi: TestClient;
  signedAt: number;
  user(name: string): Promise<SessionUser>;
  addressOf(user: SessionUser): Promise<Address>;
}

let current: { label: string; startBlock: bigint } | null = null;

/** Reverts the node to its post-deploy snapshot so seats, nullifiers, and time start clean. */
async function freshChain(): Promise<number> {
  if (snapshotId) await nodeControl.revert({ id: snapshotId });
  snapshotId = await nodeControl.snapshot();
  await nodeControl.mine({ blocks: 1 });
  return Number((await publicClient.getBlock()).timestamp);
}

async function scene(label: string, options: { registerKeys?: boolean } = {}): Promise<Scene> {
  const signedAt = await freshChain();
  current = { label, startBlock: await publicClient.getBlockNumber({ cacheTime: 0 }) };
  const fixtures = await buildFixtureSet(signedAt);
  if (options.registerKeys !== false) await registerDkimKeys(fixtures);
  const testDb = createTestDb();
  const env: PassVouchEnv = {
    DB: testDb.d1,
    PASSVOUCH_CHAIN: "anvil",
    BASE_RPC_URL: deployment.rpcUrl,
    ESCROW_ADDRESS: deployment.escrow,
    TOKEN_ADDRESS: deployment.token,
    DEPLOYER_PRIVATE_KEY: DEPLOYER_KEY,
    FEE_RECIPIENT,
  };
  const services = createServices(env, {
    resolver: fixtures.resolver,
    publisher: new RecordingPublisher(),
    kv: new MemoryKv(),
  });
  const { adapter } = services.runtime;
  if (!(adapter instanceof JsonRpcEscrowAdapter))
    throw new TypeError("PASSVOUCH_CHAIN=anvil must wire the JSON-RPC adapter");
  const user = async (name: string): Promise<SessionUser> => {
    const id = nanoid();
    const email = `${name.toLowerCase().replaceAll(" ", ".")}@users.example.com`;
    await services.db.insert(schema.user).values({ id, name, email });
    return { id, name, email, image: null };
  };
  const clientFor = (person: SessionUser): TestClient => {
    const context: RequestContext = { services, user: person };
    return createRouterClient(router, { context });
  };
  const seller = await user("Pat Seller");
  const buyer = await user("Fan Buyer");
  return {
    fixtures,
    services,
    adapter,
    seller,
    buyer,
    sellerApi: clientFor(seller),
    buyerApi: clientFor(buyer),
    signedAt,
    user,
    async addressOf(person) {
      return (await actorFor(services, person.id)).address;
    },
  };
}

async function listDeal(s: Scene) {
  const verified = await s.sellerApi.deals.verifyListingEmail({
    email: emlInput(s.fixtures.emls.ticketmasterReceipt),
    priceCents: PRICE_CENTS,
  });
  return s.sellerApi.deals.create({
    verificationId: verified.verificationId,
    seatIndex: 0,
    priceCents: PRICE_CENTS,
  });
}

async function fundDeal(s: Scene, dealId: string) {
  await s.buyerApi.wallet.claimTestnetFunds({});
  return s.buyerApi.deals.fund({
    dealId,
    ticketEmail: BUYER_TRANSFER_EMAIL,
    ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
  });
}

async function onchainIdOf(s: Scene, dealId: string): Promise<Hex32> {
  const [row] = await s.services.db.select().from(schema.deals).where(eq(schema.deals.id, dealId));
  if (!row) throw new Error("deal row missing");
  return row.onchainDealId;
}

async function expectResolved(
  s: Scene,
  dealId: string,
  expected: { state: "Released" | "Refunded"; reason: string },
): Promise<void> {
  const deal = await chainDeal(await onchainIdOf(s, dealId));
  expect(DEAL_STATE_NAMES[deal.state]).toBe(expected.state);
  expect(RESOLUTION_REASON_NAMES[deal.reason]).toBe(expected.reason);
  expect(await tokenBalance(deployment.escrow)).toBe(0n);
}

/** DKIM-verifies `raw` for `person`, attests it with the real prover, and returns a contract proof. */
async function proofFor(
  s: Scene,
  person: SessionUser,
  raw: string,
  kind: EmailKindName,
  expectedKind: (typeof PROOF_KIND)[keyof typeof PROOF_KIND],
) {
  const { email } = await ingestEmail(s.services, person.id, emlInput(raw), kind);
  const actor = await actorFor(s.services, person.id);
  const proved = await s.services.runtime.prover.prove({
    verified: email,
    expectedKind,
    subject: actor.address,
    seatIndex: 0,
  });
  if (proved.status !== "ready") throw new Error("expected a ready proof");
  return { actor, proof: proved.proof };
}

const newRef = (): Hex32 => asHex32(keccak256(stringToHex(`anvil-ref-${nanoid()}`)));

describe.skipIf(!TOOLS_PRESENT)("real EVM end-to-end on a spawned Anvil node", () => {
  beforeAll(async () => {
    const rpcUrl = await startAnvil();
    deployment = await deployContracts(rpcUrl);
    publicClient = createPublicClient({ chain: foundry, transport: http(rpcUrl) });
    nodeControl = createTestClient({ chain: foundry, mode: "anvil", transport: http(rpcUrl) });
    console.info(
      `[anvil] node ${rpcUrl} escrow ${deployment.escrow} verifier ${deployment.verifier} registry ${deployment.registry} token ${deployment.token}`,
    );
  }, 600_000);

  afterEach(async () => {
    if (current) await printEvidence(current.label, current.startBlock);
    current = null;
  });

  afterAll(async () => {
    const child = anvil;
    stopAnvil("SIGTERM");
    if (child?.exitCode === null)
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          stopAnvil("SIGKILL");
          resolve();
        }, 3000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    console.info(
      `[anvil] total ${evidenceTotals.transactions} transactions, ${evidenceTotals.gas} gas`,
    );
  });

  it("deploys the real contracts with demo timers", async () => {
    const s = await scene("deploy");
    expect(await s.adapter.timerConfig()).toEqual({
      transferWindow: 120,
      inspectWindow: 180,
      challengeWindow: 60,
      settlementGrace: 30,
      maxClockSkew: 300,
    });
    expect(await s.adapter.verifierAddress()).toBe(deployment.verifier.toLowerCase());
    expect(s.adapter.escrowAddress).toBe(deployment.escrow.toLowerCase());
    expect(s.adapter.chainId).toBe(31_337);
    expect(await publicClient.getChainId()).toBe(31_337);
    const trusted = await publicClient.readContract({
      address: deployment.escrow,
      abi: passVouchEscrowAbi,
      functionName: "verifier",
    });
    expect(trusted.toLowerCase()).toBe(deployment.verifier);
  });

  it("a) happy path: list, mint, fund, mark transferred, confirm, and pay 99% / 1%", async () => {
    const s = await scene("a-happy-path");
    const { deal } = await listDeal(s);
    expect(deal.status).toBe("open");
    const sellerAddress = await s.addressOf(s.seller);
    const buyerAddress = await s.addressOf(s.buyer);
    const onchainId = await onchainIdOf(s, deal.id);
    expect(DEAL_STATE_NAMES[(await chainDeal(onchainId)).state]).toBe("Open");

    await s.buyerApi.wallet.claimTestnetFunds({});
    expect(await tokenBalance(buyerAddress)).toBe(FAUCET_UNITS);
    const funded = await s.buyerApi.deals.fund({
      dealId: deal.id,
      ticketEmail: BUYER_TRANSFER_EMAIL,
      ticketEmailConfirm: BUYER_TRANSFER_EMAIL,
    });
    expect(funded.status).toBe("funded");
    expect(DEAL_STATE_NAMES[(await chainDeal(onchainId)).state]).toBe("Funded");
    expect(await tokenBalance(deployment.escrow)).toBe(PRICE_UNITS);
    expect(await tokenBalance(buyerAddress)).toBe(FAUCET_UNITS - PRICE_UNITS);

    expect((await s.sellerApi.deals.markTransferred({ dealId: deal.id })).status).toBe(
      "transferred",
    );
    expect(DEAL_STATE_NAMES[(await chainDeal(onchainId)).state]).toBe("Transferred");
    const released = await s.buyerApi.deals.confirmReceived({ dealId: deal.id });
    expect(released.resolution).toEqual({ type: "released", reason: "buyer_confirmed" });

    await expectResolved(s, deal.id, { state: "Released", reason: "BuyerConfirmed" });
    expect(await tokenBalance(sellerAddress)).toBe(SELLER_UNITS);
    expect(await tokenBalance(FEE_RECIPIENT)).toBe(FEE_UNITS);
    expect(await tokenBalance(buyerAddress)).toBe(FAUCET_UNITS - PRICE_UNITS);
    expect(SELLER_UNITS).toBe(247_500_000n);
    expect(FEE_UNITS).toBe(2_500_000n);
    expect((await s.sellerApi.wallet.get({})).balanceCents).toBe(24_750);
  }, 180_000);

  it("b) seller claim, challenge window, and keeper finalize pay out onchain", async () => {
    const s = await scene("b-claim-keeper-finalize");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    const onchainId = await onchainIdOf(s, deal.id);

    const claim = await s.sellerApi.deals.claimWithProof({
      dealId: deal.id,
      email: emlInput(s.fixtures.emls.sellerTransferAccepted),
    });
    expect(claim.status).toBe("accepted");
    const pending = await chainDeal(onchainId);
    expect(DEAL_STATE_NAMES[pending.state]).toBe("ClaimPending");
    const { challengeWindow } = await s.adapter.timerConfig();
    expect(Number(pending.claimWindowEndsAt) - Number(pending.claimInitiatedAt)).toBe(
      challengeWindow,
    );

    const early = await runKeeper(s.services, deal.id);
    expect(early.outcome).toBe("waiting");
    expect(await sweepKeeper(s.services)).toEqual([]);

    await advanceTo(Number(pending.claimWindowEndsAt));
    const swept = await sweepKeeper(s.services);
    expect(swept.map((result) => result.outcome)).toEqual(["settled"]);

    await expectResolved(s, deal.id, { state: "Released", reason: "ClaimFinalized" });
    expect(await tokenBalance(await s.addressOf(s.seller))).toBe(SELLER_UNITS);
    expect(await tokenBalance(FEE_RECIPIENT)).toBe(FEE_UNITS);
    expect(await tokenBalance(await s.addressOf(s.buyer))).toBe(FAUCET_UNITS - PRICE_UNITS);
    expect((await s.sellerApi.deals.getById({ dealId: deal.id })).resolution).toEqual({
      type: "released",
      reason: "claim_finalized",
    });
  }, 180_000);

  it("b2) a party can finalize the claim through the API once the window ends", async () => {
    const s = await scene("b2-claim-api-finalize");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    await s.sellerApi.deals.claimWithProof({
      dealId: deal.id,
      email: emlInput(s.fixtures.emls.sellerTransferAccepted),
    });
    const onchainId = await onchainIdOf(s, deal.id);
    const pending = await chainDeal(onchainId);
    expect((await rejects(s.sellerApi.deals.finalizeClaim({ dealId: deal.id }))).code).toBe(
      "DEADLINE_NOT_REACHED",
    );
    await advanceTo(Number(pending.claimWindowEndsAt));
    const done = await s.sellerApi.deals.finalizeClaim({ dealId: deal.id });
    expect(done.resolution).toEqual({ type: "released", reason: "claim_finalized" });
    await expectResolved(s, deal.id, { state: "Released", reason: "ClaimFinalized" });
    expect(await tokenBalance(await s.addressOf(s.seller))).toBe(SELLER_UNITS);
  }, 180_000);

  it("c) a wrong-seat buyer dispute proof refunds the buyer 100% at once", async () => {
    const s = await scene("c-wrong-seat-dispute");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    const onchainId = await onchainIdOf(s, deal.id);
    await s.sellerApi.deals.claimWithProof({
      dealId: deal.id,
      email: emlInput(s.fixtures.emls.sellerTransferAccepted),
    });
    expect(DEAL_STATE_NAMES[(await chainDeal(onchainId)).state]).toBe("ClaimPending");

    const result = await s.buyerApi.deals.disputeWithProof({
      dealId: deal.id,
      email: emlInput(s.fixtures.emls.buyerTransferAcceptedWrongSeat),
    });
    expect(result.status).toBe("accepted");

    await expectResolved(s, deal.id, { state: "Refunded", reason: "SeatMismatchProven" });
    expect(await tokenBalance(await s.addressOf(s.buyer))).toBe(FAUCET_UNITS);
    expect(await tokenBalance(await s.addressOf(s.seller))).toBe(0n);
    expect(await tokenBalance(FEE_RECIPIENT)).toBe(0n);
    const listing = (await chainDeal(onchainId)).listingNullifier;
    expect(
      await publicClient.readContract({
        address: deployment.escrow,
        abi: passVouchEscrowAbi,
        functionName: "listingBurned",
        args: [listing],
      }),
    ).toBe(true);
    expect((await s.buyerApi.deals.getById({ dealId: deal.id })).resolution).toEqual({
      type: "refunded",
      reason: "seat_mismatch_proven",
    });
  }, 180_000);

  it("c2) a dispute whose email shows the agreed seat reverts SeatMatches and moves no funds", async () => {
    const s = await scene("c2-dispute-matching-seat");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    const { actor, proof } = await proofFor(
      s,
      s.buyer,
      s.fixtures.emls.buyerTransferAcceptedMatching,
      "buyer_transfer_accepted",
      PROOF_KIND.BuyerTransferAccepted,
    );
    const revert = await revertOf(
      s.adapter.disputeWithProof(actor, { dealId: await onchainIdOf(s, deal.id), proof }),
    );
    expect(revert.revert).toBe("SeatMatches");
    expect(await tokenBalance(deployment.escrow)).toBe(PRICE_UNITS);
  }, 180_000);

  it("d) timeout: the keeper-relayed refund returns 100% once the transfer window and grace pass", async () => {
    const s = await scene("d-timeout-refund");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    const onchainId = await onchainIdOf(s, deal.id);
    const funded = await chainDeal(onchainId);
    const { settlementGrace } = await s.adapter.timerConfig();
    const refundableAt = Number(funded.transferWindowEndsAt) + settlementGrace;

    expect((await rejects(s.buyerApi.deals.refundExpired({ dealId: deal.id }))).code).toBe(
      "DEADLINE_NOT_REACHED",
    );
    await advanceTo(refundableAt);
    const refunded = await s.buyerApi.deals.refundExpired({ dealId: deal.id });
    expect(refunded.resolution).toEqual({ type: "refunded", reason: "transfer_window_expired" });

    await expectResolved(s, deal.id, { state: "Refunded", reason: "TransferWindowExpired" });
    expect(await tokenBalance(await s.addressOf(s.buyer))).toBe(FAUCET_UNITS);
    expect(await tokenBalance(await s.addressOf(s.seller))).toBe(0n);
    expect(await tokenBalance(FEE_RECIPIENT)).toBe(0n);
  }, 180_000);

  it("d2) inspect-window expiry refunds through the cron sweep", async () => {
    const s = await scene("d2-inspect-expiry-sweep");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    await s.sellerApi.deals.markTransferred({ dealId: deal.id });
    const onchainId = await onchainIdOf(s, deal.id);
    const transferred = await chainDeal(onchainId);
    const { settlementGrace } = await s.adapter.timerConfig();
    expect(await sweepKeeper(s.services)).toEqual([]);
    await advanceTo(Number(transferred.inspectWindowEndsAt) + settlementGrace);
    expect((await sweepKeeper(s.services)).map((result) => result.outcome)).toEqual(["settled"]);
    await expectResolved(s, deal.id, { state: "Refunded", reason: "InspectWindowExpired" });
    expect(await tokenBalance(await s.addressOf(s.buyer))).toBe(FAUCET_UNITS);
  }, 180_000);

  it("e1) an unregistered DKIM key reverts DkimKeyNotRegistered onchain", async () => {
    const s = await scene("e1-unregistered-dkim-key", { registerKeys: false });
    const verified = await s.sellerApi.deals.verifyListingEmail({
      email: emlInput(s.fixtures.emls.ticketmasterReceipt),
      priceCents: PRICE_CENTS,
    });
    const failure = await rejects(
      s.sellerApi.deals.create({
        verificationId: verified.verificationId,
        seatIndex: 0,
        priceCents: PRICE_CENTS,
      }),
    );
    expect(failure.code).toBe("EMAIL_SIGNATURE_INVALID");

    const { actor, proof } = await proofFor(
      s,
      s.seller,
      s.fixtures.emls.ticketmasterReceipt,
      "listing_receipt",
      PROOF_KIND.ListingReceipt,
    );
    const revert = await revertOf(
      s.adapter.openDeal(actor, { ref: newRef(), amount: PRICE_UNITS, proof }),
    );
    expect(revert.revert).toBe("DkimKeyNotRegistered");
    expect(revert.args[0]).toBe("ticketmaster.com");

    await registerDkimKeys(s.fixtures);
    const opened = await s.adapter.openDeal(actor, { ref: newRef(), amount: PRICE_UNITS, proof });
    expect(opened.logs.map((log) => log.name)).toEqual(["DealOpened"]);
  }, 180_000);

  it("e2) a second funder reverts SeatInEscrow, then both paths revert SeatAlreadySold after release", async () => {
    const s = await scene("e2-duplicate-listing");
    const { deal } = await listDeal(s);
    const rival = await s.user("Sam Rival");
    const bystander = await s.user("Ted Bystander");
    const duplicate = await signMessage(
      s.fixtures.signers.ticketmaster,
      listingReceiptMessage({
        provider: "ticketmaster",
        messageId: "order-receipt-duplicate-201",
        date: "Tue, 14 Apr 2026 09:12:44 -0700",
        to: s.fixtures.scenario.seller,
        event: FIXTURE_EVENT,
        ownerFirstName: "Pat",
        seats: [AGREED_SEAT],
      }),
      { signedAtSeconds: s.signedAt },
    );
    const { actor, proof } = await proofFor(
      s,
      rival,
      duplicate,
      "listing_receipt",
      PROOF_KIND.ListingReceipt,
    );
    const rivalRef = newRef();
    await s.adapter.openDeal(actor, { ref: rivalRef, amount: PRICE_UNITS, proof });
    const rivalDealId = s.adapter.computeDealId(actor.address, rivalRef);

    await fundDeal(s, deal.id);
    const bystanderActor = await actorFor(s.services, bystander.id);
    await s.adapter.wallets.mintTestFunds(bystanderActor.address, PRICE_UNITS);
    const fundRival = () =>
      s.adapter.fund(bystanderActor, {
        dealId: rivalDealId,
        amount: PRICE_UNITS,
        buyerEmailCommitment: asHex32(keccak256(stringToHex("commitment"))),
        recipientHintHash: asHex32(keccak256(stringToHex("hint"))),
      });
    const locked = await revertOf(fundRival());
    expect(locked.revert).toBe("SeatInEscrow");
    expect(await tokenBalance(deployment.escrow)).toBe(PRICE_UNITS);

    await s.sellerApi.deals.markTransferred({ dealId: deal.id });
    await s.buyerApi.deals.confirmReceived({ dealId: deal.id });
    expect((await revertOf(fundRival())).revert).toBe("SeatAlreadySold");
    const sold = await revertOf(
      s.adapter.openDeal(actor, { ref: newRef(), amount: PRICE_UNITS, proof }),
    );
    expect(sold.revert).toBe("SeatAlreadySold");
  }, 180_000);

  it("e3) a tampered email is rejected before any transaction", async () => {
    const s = await scene("e3-tampered-email");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    const onchainId = await onchainIdOf(s, deal.id);
    const before = await publicClient.getBlockNumber({ cacheTime: 0 });
    const failure = await rejects(
      s.sellerApi.deals.claimWithProof({
        dealId: deal.id,
        email: emlInput(s.fixtures.emls.tamperedBody),
      }),
    );
    expect(failure.code).toBe("EMAIL_SIGNATURE_INVALID");
    expect(await publicClient.getBlockNumber({ cacheTime: 0 })).toBe(before);
    expect(DEAL_STATE_NAMES[(await chainDeal(onchainId)).state]).toBe("Funded");
  }, 180_000);

  it("e4) the contract itself refuses early settlement and wrong-party calls", async () => {
    const s = await scene("e4-early-and-wrong-party");
    const { deal } = await listDeal(s);
    await fundDeal(s, deal.id);
    const onchainId = await onchainIdOf(s, deal.id);
    const sellerActor = await actorFor(s.services, s.seller.id);
    const buyerActor = await actorFor(s.services, s.buyer.id);

    expect((await revertOf(s.adapter.refundExpired(onchainId))).revert).toBe("DeadlineNotReached");
    expect((await revertOf(s.adapter.confirmReceived(sellerActor, onchainId))).revert).toBe(
      "NotBuyer",
    );
    expect((await revertOf(s.adapter.markTransferred(buyerActor, onchainId))).revert).toBe(
      "NotSeller",
    );

    await s.sellerApi.deals.claimWithProof({
      dealId: deal.id,
      email: emlInput(s.fixtures.emls.sellerTransferAccepted),
    });
    expect((await revertOf(s.adapter.finalizeClaim(onchainId))).revert).toBe("ChallengeWindowOpen");
    expect(DEAL_STATE_NAMES[(await chainDeal(onchainId)).state]).toBe("ClaimPending");
    expect(await tokenBalance(deployment.escrow)).toBe(PRICE_UNITS);
  }, 180_000);

  it("rejects a client that was built for another chain id", async () => {
    const s = await scene("chain-guard");
    const wrong = new JsonRpcEscrowAdapter({
      chainId: 84_532,
      rpcUrl: deployment.rpcUrl,
      escrowAddress: deployment.escrow,
      tokenAddress: deployment.token,
      deployerPrivateKey: DEPLOYER_KEY,
    });
    await expect(wrong.mintTestFunds(await s.addressOf(s.buyer), 1n)).rejects.toThrow(
      "RPC reports chain 31337",
    );
    expect(await tokenBalance(await s.addressOf(s.buyer))).toBe(0n);
  }, 60_000);
});

describe("JsonRpcEscrowAdapter guards", () => {
  it("refuses Base mainnet at construction", () => {
    expect(
      () =>
        new JsonRpcEscrowAdapter({
          // @ts-expect-error mainnet is outside the supported chain ids on purpose
          chainId: 8453,
          rpcUrl: "http://127.0.0.1:1",
          escrowAddress: asAddress("0x000000000000000000000000000000000000dead"),
          tokenAddress: asAddress("0x000000000000000000000000000000000000beef"),
          deployerPrivateKey: DEPLOYER_KEY,
        }),
    ).toThrow("Anvil (31337) and Base Sepolia (84532)");
  });
});
