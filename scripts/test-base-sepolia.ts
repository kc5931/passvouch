/**
 * Live PassVouch swap on Base Sepolia (or a local Anvil node) with real signed transactions.
 *
 * Run `bun --env-file=.env.sepolia scripts/test-base-sepolia.ts --dry-run` to check readiness. Omit
 * `--dry-run` to send both test swaps.
 *
 * Env: `DEPLOYER_PRIVATE_KEY` (or `TESTNET_PRIVATE_KEY`), `BASE_RPC_URL` (default
 * https://sepolia.base.org), optional `ESCROW_ADDRESS` and `TOKEN_ADDRESS` to attach. Without them
 * the script reads `contracts/deployments/<chainId>.json`, and deploys with `Deploy.s.sol` (demo
 * timers, deployer as attester) when neither exists. Flags: `--dry-run` (RPC, balance and
 * deployment checks only, spends no gas), `--deploy` (deploy even when a deployment exists).
 *
 * Fixture DKIM keys are fresh per run and registered on the live `DKIMRegistry`, so the deployer
 * must own it. Only chain ids 84532 and 31337 are accepted, never Base mainnet.
 */
/* oxlint-disable max-lines, max-lines-per-function, eslint/no-await-in-loop, eslint/no-console */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { Temporal } from "temporal-polyfill";
import { createPublicClient, createWalletClient, formatEther, http, isHex, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, foundry } from "viem/chains";

import { createStaticKeyResolver, verifyDkim } from "../src/lib/zkemail/dkim";
import {
  listingReceiptMessage,
  sellerAcceptedMessage,
  buyerAcceptedMessage,
} from "../src/lib/zkemail/samples";
import type { SampleSeat } from "../src/lib/zkemail/samples";
import { createDkimSigner, signMessage } from "../src/lib/zkemail/signer";
import type { EmailKindName, VerifiedEmail } from "../src/lib/zkemail/types";
import { verifyEmail } from "../src/lib/zkemail/verifier";
import { passVouchEscrowAbi } from "../src/server/chain/abi";
import { DEAL_STATE_NAMES, PROOF_KIND } from "../src/server/chain/adapter";
import type { Address, Hex, Hex32, TxOutcome, UserId } from "../src/server/chain/adapter";
import { asAddress, asHex32, asUserId } from "../src/server/chain/brands";
import { JsonRpcEscrowAdapter } from "../src/server/chain/evm-rpc";
import type { JsonRpcChainId } from "../src/server/chain/evm-rpc";
import { AttestedDkimProver } from "../src/server/email/prover";
import { buyerEmailHash, recipientHintHash } from "../src/shared/canonical";

const run = promisify(execFile);

const DEFAULT_RPC_URL = "https://sepolia.base.org";
const FORGE = join(homedir(), ".foundry/bin/forge");
const CONTRACTS_DIR = join(import.meta.dirname, "../contracts");
const PRICE_UNITS = 420_000_000n;
const REFUND_UNITS = 350_000_000n;
const FEE_UNITS = PRICE_UNITS / 100n;
const BUYER_EMAIL = "bea@demo-mail.passvouch.app";
const SELLER_EMAIL = "seller@example.com";
const EVENT_LEAD_SECONDS = 45 * 24 * 3600;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Deployer balance a full run needs: four gas top-ups, plus a margin for transactions. */
const MIN_RUN_BALANCE_WEI = 3_000_000_000_000_000n;
const MIN_DEPLOY_BALANCE_WEI = 2_000_000_000_000_000n;

const registryAbi = parseAbi([
  "function setDKIMPublicKeyHash(string domainName, bytes32 publicKeyHash)",
  "function owner() view returns (address)",
]);
const verifierAbi = parseAbi(["function attester() view returns (address)"]);

interface Deployment {
  escrow: Address;
  token: Address;
  source: string;
}

class Fail extends Error {}

function log(message = ""): void {
  console.info(message);
}

function explorer(chainId: number, hash: string): string {
  return chainId === 84_532 ? `https://sepolia.basescan.org/tx/${hash}` : `tx ${hash}`;
}

function printTx(chainId: number, label: string, tx: TxOutcome): void {
  log(`  ${label.padEnd(22)} ${explorer(chainId, tx.txHash)}`);
}

function keyFromEnv(): Hex {
  const value = process.env.DEPLOYER_PRIVATE_KEY ?? process.env.TESTNET_PRIVATE_KEY;
  if (!value) throw new Fail("Set DEPLOYER_PRIVATE_KEY (or TESTNET_PRIVATE_KEY).");
  if (!isHex(value, { strict: true }) || value.length !== 66)
    throw new Fail("The private key must be 0x plus 64 hex characters.");
  return value;
}

function readDeployment(chainId: number): Deployment | null {
  const { ESCROW_ADDRESS, TOKEN_ADDRESS } = process.env;
  if (ESCROW_ADDRESS && TOKEN_ADDRESS)
    return {
      escrow: asAddress(ESCROW_ADDRESS),
      token: asAddress(TOKEN_ADDRESS),
      source: "ESCROW_ADDRESS and TOKEN_ADDRESS",
    };
  const file = join(CONTRACTS_DIR, `deployments/${chainId}.json`);
  if (!existsSync(file)) return null;
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("escrow" in parsed) ||
    !("token" in parsed) ||
    typeof parsed.escrow !== "string" ||
    typeof parsed.token !== "string"
  )
    throw new Fail(`${file} has no escrow and token addresses.`);
  return {
    escrow: asAddress(parsed.escrow),
    token: asAddress(parsed.token),
    source: `contracts/deployments/${chainId}.json`,
  };
}

function forgedAddress(output: string, name: string): Address {
  const match = new RegExp(`^\\s*${name}\\s+(0x[0-9a-fA-F]{40})`, "m").exec(output);
  if (!match?.[1]) throw new Fail(`forge output has no ${name}:\n${output}`);
  return asAddress(match[1]);
}

async function deployContracts(rpcUrl: string, key: Hex, deployer: Address): Promise<Deployment> {
  log("Deploying with Deploy.s.sol (demo timers, deployer is the attester)...");
  const { stdout } = await run(
    FORGE,
    [
      "script",
      "script/Deploy.s.sol:Deploy",
      "--rpc-url",
      rpcUrl,
      "--broadcast",
      "--private-key",
      key,
    ],
    {
      cwd: CONTRACTS_DIR,
      env: {
        ...process.env,
        TIMER_PROFILE: "demo",
        ATTESTER: deployer,
        FEE_RECIPIENT: process.env.FEE_RECIPIENT ?? deployer,
      },
      maxBuffer: 32 * 1024 * 1024,
      timeout: 540_000,
    },
  );
  const escrow = forgedAddress(stdout, "escrow");
  log(`  escrow ${escrow}`);
  return { escrow, token: forgedAddress(stdout, "token"), source: "fresh Deploy.s.sol run" };
}

function chainOf(chainId: number) {
  if (chainId === 84_532) return baseSepolia;
  if (chainId === 31_337) return foundry;
  throw new Fail(`Chain ${chainId} is not allowed. Use Base Sepolia (84532) or Anvil (31337).`);
}

interface Checked {
  chainId: JsonRpcChainId;
  deployer: Address;
  balance: bigint;
  head: bigint;
  gasPrice: bigint;
}

async function checkNode(rpcUrl: string, deployer: Address): Promise<Checked> {
  const probe = createPublicClient({ transport: http(rpcUrl) });
  const chainId = await probe.getChainId().catch((error: unknown) => {
    throw new Fail(
      `RPC ${rpcUrl} is unreachable: ${error instanceof Error ? error.message : String(error)}`,
    );
  });
  if (chainId !== 84_532 && chainId !== 31_337) {
    chainOf(chainId);
    throw new Fail("unreachable");
  }
  const client = createPublicClient({ chain: chainOf(chainId), transport: http(rpcUrl) });
  const [balance, head, gasPrice] = await Promise.all([
    client.getBalance({ address: deployer }),
    client.getBlockNumber({ cacheTime: 0 }),
    client.getGasPrice(),
  ]);
  return { chainId, deployer, balance, head, gasPrice };
}

async function inspectDeployment(rpcUrl: string, chainId: JsonRpcChainId, deployment: Deployment) {
  const client = createPublicClient({ chain: chainOf(chainId), transport: http(rpcUrl) });
  for (const [name, address] of [
    ["escrow", deployment.escrow],
    ["token", deployment.token],
  ] as const) {
    const code = await client.getCode({ address });
    if (!code || code === "0x")
      throw new Fail(`No contract code at ${name} ${address} on chain ${chainId}.`);
  }
  const [verifier, timers, token] = await Promise.all([
    client.readContract({
      address: deployment.escrow,
      abi: passVouchEscrowAbi,
      functionName: "verifier",
    }),
    client.readContract({
      address: deployment.escrow,
      abi: passVouchEscrowAbi,
      functionName: "timerConfig",
    }),
    client.readContract({
      address: deployment.escrow,
      abi: passVouchEscrowAbi,
      functionName: "token",
    }),
  ]);
  if (token.toLowerCase() !== deployment.token)
    throw new Fail("The escrow does not use the given token.");
  const [attester, registry] = await Promise.all([
    client.readContract({ address: verifier, abi: verifierAbi, functionName: "attester" }),
    client.readContract({
      address: verifier,
      abi: parseAbi(["function dkimRegistry() view returns (address)"]),
      functionName: "dkimRegistry",
    }),
  ]);
  const owner = await client.readContract({
    address: registry,
    abi: registryAbi,
    functionName: "owner",
  });
  return {
    verifier: asAddress(verifier),
    attester: asAddress(attester),
    registry: asAddress(registry),
    owner: asAddress(owner),
    timers,
  };
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function utcOf(seconds: number) {
  return Temporal.Instant.fromEpochMilliseconds(seconds * 1000).toZonedDateTimeISO("UTC");
}

function weekdayOf(date: Temporal.ZonedDateTime): string {
  return WEEKDAYS[date.dayOfWeek % 7] ?? "Sun";
}

function eventLine(chainNow: number) {
  const date = utcOf(chainNow + EVENT_LEAD_SECONDS);
  return {
    name: `PassVouch Live Test ${chainNow}`,
    dateLine: `${weekdayOf(date)} • ${MONTHS[date.month - 1]} ${date.day}, ${date.year} • 7:30 PM`,
    venue: "Base Sepolia Arena",
  };
}

function rfcDate(seconds: number): string {
  const date = utcOf(seconds);
  return `${weekdayOf(date)}, ${pad(date.day)} ${MONTHS[date.month - 1]} ${date.year} ${pad(date.hour)}:${pad(date.minute)}:${pad(date.second)} +0000`;
}

function randomSeat(): SampleSeat {
  const bytes = crypto.getRandomValues(new Uint32Array(3));
  return {
    section: String(100 + ((bytes[0] ?? 0) % 400)),
    row: String(1 + ((bytes[1] ?? 0) % 60)),
    seat: String(1 + ((bytes[2] ?? 0) % 40)),
  };
}

function runId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function expect(condition: boolean, message: string): void {
  if (!condition) throw new Fail(`Check failed: ${message}`);
}

class Session {
  private readonly signer;
  private readonly resolver;

  constructor(
    readonly adapter: JsonRpcEscrowAdapter,
    readonly prover: AttestedDkimProver,
    private readonly now: number,
    readonly id: string,
    signer: Awaited<ReturnType<typeof createDkimSigner>>,
  ) {
    this.signer = signer;
    this.resolver = createStaticKeyResolver({
      [`${signer.selector}._domainkey.${signer.domain}`]: signer.publicKey,
    });
  }

  static async create(adapter: JsonRpcEscrowAdapter, prover: AttestedDkimProver, now: number) {
    const signer = await createDkimSigner("demo-mail.passvouch.app", `live${now}`);
    return new Session(adapter, prover, now, runId(), signer);
  }

  async dkimKeyHash(): Promise<Hex32> {
    const raw = await signMessage(
      this.signer,
      listingReceiptMessage(this.base("probe", [randomSeat()])),
      {
        signedAtSeconds: this.now,
      },
    );
    const dkim = await verifyDkim(raw, { resolver: this.resolver, nowMs: this.now * 1000 });
    if (!dkim.ok) throw new Fail(`Fixture DKIM did not verify: ${dkim.reason}`);
    return asHex32(dkim.publicKeyHash);
  }

  private base(tag: string, seats: SampleSeat[]) {
    return {
      provider: "demo" as const,
      messageId: `${tag}-${this.id}-${crypto.randomUUID().slice(0, 8)}`,
      date: rfcDate(this.now),
      to: SELLER_EMAIL,
      event: eventLine(this.now),
      ownerFirstName: "Sam",
      seats,
    };
  }

  private async verified(raw: string, kind: EmailKindName): Promise<VerifiedEmail> {
    const result = await verifyEmail(
      raw,
      { resolver: this.resolver, allowDemo: true, nowMs: this.now * 1000 },
      kind,
    );
    if (!result.ok) throw new Fail(`Email ${kind} failed verification: ${JSON.stringify(result)}`);
    return result.email;
  }

  async listingEmail(seat: SampleSeat) {
    const raw = await signMessage(
      this.signer,
      listingReceiptMessage(this.base("receipt", [seat])),
      {
        signedAtSeconds: this.now,
      },
    );
    return this.verified(raw, "listing_receipt");
  }

  async sellerAccepted(at: number) {
    const raw = await signMessage(
      this.signer,
      sellerAcceptedMessage({
        ...this.base("seller-accepted", []),
        date: rfcDate(at),
        maskedRecipient: "b*@demo-mail.passvouch.app",
      }),
      { signedAtSeconds: at },
    );
    return this.verified(raw, "seller_transfer_accepted");
  }

  async buyerAccepted(at: number, seat: SampleSeat) {
    const raw = await signMessage(
      this.signer,
      buyerAcceptedMessage({
        ...this.base("buyer-accepted", [seat]),
        date: rfcDate(at),
        to: BUYER_EMAIL,
        senderFirstName: "Sam S.",
      }),
      { signedAtSeconds: at },
    );
    return this.verified(raw, "buyer_transfer_accepted");
  }
}

interface Party {
  userId: UserId;
  address: Address;
}

async function party(adapter: JsonRpcEscrowAdapter, name: string, id: string): Promise<Party> {
  const userId = asUserId(`live-${name}-${id}`);
  const wallet = await adapter.ensureWallet(userId);
  return { userId, address: wallet.address };
}

async function openListing(
  s: Session,
  seller: Party,
  seat: SampleSeat,
  chainId: number,
  amount: bigint,
) {
  const email = await s.listingEmail(seat);
  const proved = await s.prover.prove({
    verified: email,
    expectedKind: PROOF_KIND.ListingReceipt,
    subject: seller.address,
    seatIndex: 0,
  });
  if (proved.status !== "ready") throw new Fail("The prover did not return a proof.");
  const ref = asHex32(
    `0x${Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("")}`,
  );
  const tx = await s.adapter.openDeal(seller, { ref, amount, proof: proved.proof });
  printTx(chainId, "openDeal", tx);
  return s.adapter.computeDealId(seller.address, ref);
}

async function fundListing(
  s: Session,
  buyer: Party,
  dealId: Hex32,
  chainId: number,
  amount: bigint,
) {
  const mint = await s.adapter.wallets.mintTestFunds(buyer.address, amount);
  printTx(chainId, "TestUSD.mint", mint);
  const email = BUYER_EMAIL;
  const tx = await s.adapter.fund(buyer, {
    dealId,
    amount,
    buyerEmailCommitment: s.adapter.buyerEmailCommitment(dealId, buyerEmailHash(email)),
    recipientHintHash: recipientHintHash(email, "DEMO"),
  });
  printTx(chainId, "approve + fund", tx);
}

async function stateOf(s: Session, dealId: Hex32): Promise<string> {
  const deal = await s.adapter.getDeal(dealId);
  return DEAL_STATE_NAMES[deal?.state ?? 0] ?? "None";
}

async function happyPath(s: Session, chainId: number, feeRecipient: Address) {
  log("\nHappy path: list, mint, fund, mark transferred, confirm");
  const seller = await party(s.adapter, "seller", s.id);
  const buyer = await party(s.adapter, "buyer", s.id);
  const feeBefore = await s.adapter.wallets.getTokenBalance(feeRecipient);
  const dealId = await openListing(
    s,
    seller,
    { section: "108", row: "26", seat: "13" },
    chainId,
    PRICE_UNITS,
  );
  await fundListing(s, buyer, dealId, chainId, PRICE_UNITS);
  expect((await stateOf(s, dealId)) === "Funded", "deal is Funded");
  printTx(chainId, "markTransferred", await s.adapter.markTransferred(seller, dealId));
  printTx(chainId, "confirmReceived", await s.adapter.confirmReceived(buyer, dealId));
  expect((await stateOf(s, dealId)) === "Released", "deal is Released");
  const sellerBalance = await s.adapter.wallets.getTokenBalance(seller.address);
  const feeGain = (await s.adapter.wallets.getTokenBalance(feeRecipient)) - feeBefore;
  expect(sellerBalance === PRICE_UNITS - FEE_UNITS, `seller received 99% (${sellerBalance})`);
  expect(feeGain === FEE_UNITS, `fee recipient received 1% (${feeGain})`);
  expect(
    (await s.adapter.wallets.getTokenBalance(s.adapter.escrowAddress)) === 0n,
    "escrow holds nothing",
  );
  log(`  seller ${sellerBalance} units, fee +${feeGain} units, escrow 0`);
}

async function disputePath(s: Session, chainId: number) {
  log("\nDispute path: list, fund, seller claim, wrong-seat buyer dispute");
  const seller = await party(s.adapter, "seller2", s.id);
  const buyer = await party(s.adapter, "buyer2", s.id);
  const seat = { section: "108", row: "26", seat: "14" };
  const wrongSeat = { ...seat, seat: "21" };
  const dealId = await openListing(s, seller, seat, chainId, REFUND_UNITS);
  await fundListing(s, buyer, dealId, chainId, REFUND_UNITS);

  const claimAt = await s.adapter.now();
  const claimProof = await s.prover.prove({
    verified: await s.sellerAccepted(claimAt),
    expectedKind: PROOF_KIND.SellerTransferAccepted,
    subject: seller.address,
  });
  if (claimProof.status !== "ready") throw new Fail("No claim proof.");
  printTx(
    chainId,
    "claimWithProof",
    await s.adapter.claimWithProof(seller, { dealId, proof: claimProof.proof }),
  );
  expect((await stateOf(s, dealId)) === "ClaimPending", "deal is ClaimPending");

  const disputeAt = await s.adapter.now();
  const disputeProof = await s.prover.prove({
    verified: await s.buyerAccepted(disputeAt, wrongSeat),
    expectedKind: PROOF_KIND.BuyerTransferAccepted,
    subject: buyer.address,
  });
  if (disputeProof.status !== "ready") throw new Fail("No dispute proof.");
  printTx(
    chainId,
    "disputeWithProof",
    await s.adapter.disputeWithProof(buyer, { dealId, proof: disputeProof.proof }),
  );
  expect((await stateOf(s, dealId)) === "Refunded", "deal is Refunded");
  const buyerBalance = await s.adapter.wallets.getTokenBalance(buyer.address);
  expect(buyerBalance === REFUND_UNITS, `buyer refunded 100% (${buyerBalance})`);
  expect(
    (await s.adapter.wallets.getTokenBalance(seller.address)) === 0n,
    "seller received nothing",
  );
  log(`  buyer refunded ${buyerBalance} units, seller 0`);
}

function gasLines(check: Checked): void {
  log(`  chain id      ${check.chainId}`);
  log(`  head block    ${check.head}`);
  log(`  gas price     ${check.gasPrice} wei`);
  log(`  deployer      ${check.deployer}`);
  log(`  balance       ${formatEther(check.balance)} ETH`);
}

async function main(): Promise<void> {
  const flags = new Set(process.argv.slice(2));
  const dryRun = flags.has("--dry-run");
  const rpcUrl = process.env.BASE_RPC_URL ?? DEFAULT_RPC_URL;
  const key = keyFromEnv();
  const deployer = asAddress(privateKeyToAccount(key).address);

  log(`${dryRun ? "Dry run" : "Live run"} against ${rpcUrl}`);
  const check = await checkNode(rpcUrl, deployer);
  gasLines(check);
  let deployment = flags.has("--deploy") ? null : readDeployment(check.chainId);

  if (!deployment) {
    if (dryRun) {
      log("\nNo deployment found. A live run would deploy with Deploy.s.sol first.");
      log(`  needs         ${formatEther(MIN_DEPLOY_BALANCE_WEI + MIN_RUN_BALANCE_WEI)} ETH`);
      if (check.balance < MIN_DEPLOY_BALANCE_WEI + MIN_RUN_BALANCE_WEI)
        throw new Fail(
          "Deployer balance is too low to deploy and run. Fund it from a Base Sepolia faucet.",
        );
      log("\nDry run OK. No transactions sent.");
      return;
    }
    if (check.balance < MIN_DEPLOY_BALANCE_WEI + MIN_RUN_BALANCE_WEI)
      throw new Fail(
        "Deployer balance is too low to deploy and run. Fund it from a Base Sepolia faucet.",
      );
    deployment = await deployContracts(rpcUrl, key, deployer);
  }
  log(`\nDeployment (${deployment.source})`);
  log(`  escrow        ${deployment.escrow}`);
  log(`  token         ${deployment.token}`);
  const info = await inspectDeployment(rpcUrl, check.chainId, deployment);
  log(`  verifier      ${info.verifier}`);
  log(`  registry      ${info.registry} (owner ${info.owner})`);
  log(`  attester      ${info.attester}`);
  log(
    `  timers        ${JSON.stringify(info.timers, (_key, value: unknown) => (typeof value === "bigint" ? Number(value) : value))}`,
  );

  const attesterOk = info.attester === deployer;
  const ownerOk = info.owner === deployer;
  if (!attesterOk)
    log("  WARNING: the deployer is not the attester, so attestations would not verify.");
  if (!ownerOk)
    log(
      "  WARNING: the deployer does not own the DKIM registry, so it cannot register fixture keys.",
    );
  if (check.balance < MIN_RUN_BALANCE_WEI)
    log(
      `  WARNING: balance is under ${formatEther(MIN_RUN_BALANCE_WEI)} ETH, the run may run out of gas.`,
    );
  if (dryRun) {
    if (!attesterOk || !ownerOk || check.balance < MIN_RUN_BALANCE_WEI)
      throw new Fail("Dry run found blockers above. No transactions sent.");
    log("\nDry run OK. No transactions sent.");
    return;
  }
  if (!attesterOk || !ownerOk)
    throw new Fail("The deployer key must be both attester and registry owner.");
  if (check.balance < MIN_RUN_BALANCE_WEI)
    throw new Fail("Deployer balance is too low for a full run.");

  const adapter = new JsonRpcEscrowAdapter({
    chainId: check.chainId,
    rpcUrl,
    escrowAddress: deployment.escrow,
    tokenAddress: deployment.token,
    deployerPrivateKey: key,
  });
  const now = await adapter.now();
  const prover = new AttestedDkimProver({
    chainId: check.chainId,
    verifier: () => adapter.verifierAddress(),
    attesterKey: key,
    nowSeconds: () =>
      Math.max(
        adapter.knownChainTime(),
        Math.floor(Temporal.Now.instant().epochMilliseconds / 1000),
      ),
  });
  const session = await Session.create(adapter, prover, now);

  const registry = createWalletClient({
    account: privateKeyToAccount(key),
    chain: chainOf(check.chainId),
    transport: http(rpcUrl),
  });
  const client = createPublicClient({ chain: chainOf(check.chainId), transport: http(rpcUrl) });
  log("\nRegistering this run's DKIM key");
  const registration = await registry.writeContract({
    address: info.registry,
    abi: registryAbi,
    functionName: "setDKIMPublicKeyHash",
    args: ["demo-mail.passvouch.app", await session.dkimKeyHash()],
  });
  await client.waitForTransactionReceipt({ hash: registration });
  log(`  setDKIMPublicKeyHash   ${explorer(check.chainId, registration)}`);

  const feeRecipient = asAddress(
    await client.readContract({
      address: deployment.escrow,
      abi: passVouchEscrowAbi,
      functionName: "feeRecipient",
    }),
  );
  await happyPath(session, check.chainId, feeRecipient);
  await disputePath(session, check.chainId);
  const spent = check.balance - (await client.getBalance({ address: deployer }));
  log(`\nBoth swaps settled onchain. Deployer spent ${formatEther(spent)} ETH.`);
}

main().catch((error: unknown) => {
  if (error instanceof Fail) console.error(`\n${error.message}`);
  else console.error(error);
  process.exit(1);
});
