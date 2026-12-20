import { and, eq, isNull, lte, or } from "drizzle-orm";
import type { z } from "zod";

import { schema } from "../db";
import type { WalletRow } from "../db/schema";
import { centsToUnits, unitsToCents } from "../shared/deal-status";
import {
  FAUCET_AMOUNT_CENTS,
  FAUCET_BALANCE_CAP_CENTS,
  FAUCET_COOLDOWN_SECONDS,
} from "../shared/schemas";
import type { procedureSchemas } from "../shared/schemas";
import { AppError } from "./app-error";
import { asAddress, asUserId } from "./chain/brands";
import { isoFromMs } from "./deals/view";
import type { Services } from "./services";
import { chainNowMs } from "./services";

export type WalletViewT = z.infer<typeof procedureSchemas.walletGet.output>;

const BALANCE_STALE_MS = 30_000;
const COOLDOWN_MS = FAUCET_COOLDOWN_SECONDS * 1000;

async function findWallet(services: Services, userId: string): Promise<WalletRow | null> {
  const [row] = await services.db
    .select()
    .from(schema.wallets)
    .where(
      and(
        eq(schema.wallets.userId, userId),
        eq(schema.wallets.chainId, services.config.chainId),
        isNull(schema.wallets.deletedAt),
      ),
    );
  return row ?? null;
}

/** The user's wallet row on the active chain, provisioning it on first use. */
export async function ensureWalletRow(services: Services, userId: string): Promise<WalletRow> {
  const existing = await findWallet(services, userId);
  if (existing) return existing;
  const wallet = await services.runtime.adapter.wallets.ensureWallet(asUserId(userId));
  await services.db
    .insert(schema.wallets)
    .values({
      userId,
      chainId: services.config.chainId,
      address: wallet.address.toLowerCase(),
      kind: wallet.kind,
      providerAccountRef: wallet.providerAccountRef,
    })
    .onConflictDoNothing();
  const created = await findWallet(services, userId);
  if (!created) throw new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
  return created;
}

export async function findWalletRow(services: Services, userId: string): Promise<WalletRow | null> {
  return findWallet(services, userId);
}

/** Reads the balance from the chain when the cached one is older than 30 s, or when `force` is set. */
export async function refreshBalance(
  services: Services,
  wallet: WalletRow,
  force = false,
): Promise<WalletRow> {
  const nowMs = await chainNowMs(services);
  const syncedAt = wallet.balanceSyncedAt?.getTime() ?? null;
  if (!force && syncedAt !== null && nowMs - syncedAt <= BALANCE_STALE_MS) return wallet;
  const units = await services.runtime.adapter.wallets.getTokenBalance(asAddress(wallet.address));
  const balanceUnits = Number(units);
  await services.db
    .update(schema.wallets)
    .set({ balanceUnits, balanceSyncedAt: new Date(nowMs) })
    .where(eq(schema.wallets.id, wallet.id));
  return { ...wallet, balanceUnits, balanceSyncedAt: new Date(nowMs) };
}

export async function refreshUserBalances(
  services: Services,
  userIds: readonly (string | null)[],
): Promise<void> {
  await Promise.all(
    [...new Set(userIds)].map(async (userId) => {
      if (!userId) return;
      const wallet = await findWallet(services, userId);
      if (wallet) await refreshBalance(services, wallet, true);
    }),
  );
}

export function balanceCentsOf(wallet: WalletRow): number {
  return unitsToCents(BigInt(wallet.balanceUnits));
}

function toView(services: Services, wallet: WalletRow): WalletViewT {
  const testMode = services.config.chainId !== 8453;
  const lastClaim = wallet.lastFaucetClaimedAt?.getTime() ?? null;
  return {
    balanceCents: balanceCentsOf(wallet),
    publicAddress: wallet.chainId === 84532 ? wallet.address : null,
    testMode,
    faucet: testMode
      ? {
          amountCents: FAUCET_AMOUNT_CENTS,
          nextAvailableAt: lastClaim === null ? null : isoFromMs(lastClaim + COOLDOWN_MS),
          capCents: FAUCET_BALANCE_CAP_CENTS,
        }
      : null,
  };
}

export async function getWalletView(services: Services, userId: string): Promise<WalletViewT> {
  const wallet = await refreshBalance(services, await ensureWalletRow(services, userId));
  const view = toView(services, wallet);
  const nowMs = await chainNowMs(services);
  const next = view.faucet?.nextAvailableAt ? Date.parse(view.faucet.nextAvailableAt) : null;
  if (view.faucet && next !== null && next <= nowMs) view.faucet.nextAvailableAt = null;
  return view;
}

async function restoreFaucetClaim(
  services: Services,
  walletId: string,
  claimedAt: Date,
  previous: Date | null,
): Promise<void> {
  await services.db
    .update(schema.wallets)
    .set({ lastFaucetClaimedAt: previous })
    .where(and(eq(schema.wallets.id, walletId), eq(schema.wallets.lastFaucetClaimedAt, claimedAt)));
}

/** Testnet faucet: compare-and-set reservation, cap check, mint, and restore on failure (§4.4). */
export async function claimTestnetFunds(services: Services, userId: string): Promise<WalletViewT> {
  if (services.config.chainId === 8453) throw new AppError("NOT_FOUND");
  const wallet = await ensureWalletRow(services, userId);
  const nowMs = await chainNowMs(services);
  const claimedAt = new Date(nowMs);
  const reserved = await services.db
    .update(schema.wallets)
    .set({ lastFaucetClaimedAt: claimedAt })
    .where(
      and(
        eq(schema.wallets.id, wallet.id),
        or(
          isNull(schema.wallets.lastFaucetClaimedAt),
          lte(schema.wallets.lastFaucetClaimedAt, new Date(nowMs - COOLDOWN_MS)),
        ),
      ),
    )
    .returning({ id: schema.wallets.id });
  if (reserved.length === 0) {
    const current = await findWallet(services, userId);
    const last = current?.lastFaucetClaimedAt?.getTime() ?? nowMs;
    throw new AppError("FAUCET_COOLDOWN", { nextAvailableAt: isoFromMs(last + COOLDOWN_MS) });
  }
  const previous = wallet.lastFaucetClaimedAt;
  try {
    const fresh = await refreshBalance(services, wallet, true);
    if (balanceCentsOf(fresh) >= FAUCET_BALANCE_CAP_CENTS) {
      await restoreFaucetClaim(services, wallet.id, claimedAt, previous);
      throw new AppError("FAUCET_BALANCE_CAP", { capCents: FAUCET_BALANCE_CAP_CENTS });
    }
    await services.runtime.adapter.wallets.mintTestFunds(
      asAddress(wallet.address),
      centsToUnits(FAUCET_AMOUNT_CENTS),
    );
  } catch (error) {
    if (error instanceof AppError) throw error;
    await restoreFaucetClaim(services, wallet.id, claimedAt, previous);
    throw new AppError("SERVICE_UNAVAILABLE", { retryAt: null });
  }
  const refreshed = await refreshBalance(services, wallet, true);
  return toView(services, { ...refreshed, lastFaucetClaimedAt: claimedAt });
}
