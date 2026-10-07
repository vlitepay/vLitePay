"use client";

import { AppKit } from "@circle-fin/app-kit";
import { buildAppKitViemAdapter } from "@/lib/appKitSwap";

/**
 * Circle App Kit Earn — idle-yield vaults on Arc Testnet (SDK reference:
 * https://docs.arc.network/app-kit/references/sdk-reference, kit.earn.*).
 * Same `AppKit` class as Swap (lib/appKitSwap.ts) — one App Kit instance,
 * multiple capabilities — and the same posture on adapters and API keys:
 * WalletConnect/injected wallets read and write entirely client-side
 * against their own EIP-1193 provider (buildAppKitViemAdapter, reused
 * as-is from lib/appKitSwap.ts, not duplicated here); Circle Digital
 * Wallets (email/Google) go through a server route instead — see
 * lib/appKitEarnServer.ts and hooks/useAppKitEarn.ts.
 *
 * NO API KEY IS PASSED HERE — same reasoning as appKitSwap.ts: this code
 * runs in the browser, and CIRCLE_API_KEY must never reach the client.
 *
 * CHAIN PARAM: Circle's SDK reference examples import an `EarnChain` enum
 * (`EarnChain.Arc_Testnet`), but Swap's own confirmed-working calls in
 * this codebase (lib/appKitSwap.ts) pass Arc's chain as the plain string
 * "Arc_Testnet" — not an enum import — and that's the one path already
 * verified to compile and run against the installed
 * @circle-fin/app-kit@^1.14.0. Since this file can't be built/typechecked
 * in this pass to confirm `EarnChain` is exported at that version, it
 * deliberately follows Swap's proven plain-string convention instead of
 * risking an "has no exported member 'EarnChain'" build break. Revisit
 * once the package can actually be installed and its .d.ts inspected.
 *
 * FIELD-SHAPE CAVEAT: the SDK reference confirms the method names and
 * top-level params below (exploreVaults/deposit/withdraw/getPosition).
 * currentApy is now confirmed against live data as the real APY field
 * (checked first, ahead of the other candidates kept as a fallback).
 * Other fields (asset/token, protocol/protocolName/curator,
 * guarded/isGuarded/circleGuarded) aren't yet confirmed the same way —
 * normalizeVault() below reads a short list of reasonable candidates for
 * those and falls back to `undefined` for anything not present — never a
 * fabricated number or badge. Replace with the exact field names as more
 * of them get confirmed against live data.
 */

let kitSingleton: AppKit | null = null;
function getKit(): AppKit {
  if (!kitSingleton) kitSingleton = new AppKit();
  return kitSingleton;
}

const EARN_ARC_CHAIN = "Arc_Testnet";

export interface EarnVault {
  /** Identifies this vault for deposit/withdraw/getPosition calls. */
  vaultAddress: string;
  asset: string;
  /** Whole-percentage APY (e.g. 4.5 for 4.5%) — undefined if the kit didn't return one, never a guessed value. */
  apy: number | undefined;
  protocol: string | undefined;
  guarded: boolean;
}

export interface EarnPosition {
  /** Underlying asset value of the position, human-readable decimal string, as returned by the SDK. */
  currentBalance: string | undefined;
  /** Vault shares held, human-readable decimal string, as returned by the SDK. */
  shares: string | undefined;
}

/** Rounds the SDK's raw shares string to 2 decimals for display (e.g. "11.99", not "11.994582371..."). Returns null when shares is absent or unparseable, so callers can omit the "(X shares)" suffix entirely rather than show something wrong. */
export function formatEarnShares(shares: string | undefined): string | null {
  if (!shares) return null;
  const n = Number(shares);
  return Number.isFinite(n) ? n.toFixed(2) : null;
}

/** "USDC · MORPHO" — protocol uppercased when the kit returned one, otherwise just the asset (never a guessed protocol). */
export function formatEarnVaultLabel(v: Pick<EarnVault, "asset" | "protocol">): string {
  return v.protocol ? `${v.asset} · ${v.protocol.toUpperCase()}` : v.asset;
}

/**
 * One Earn row per asset (USDC, then EURC), never one per vault. If explore
 * returned several vaults for an asset, the row is the vault the user already
 * holds a supplied balance in (so funds are never stranded without a
 * withdraw path), otherwise the one with the highest APY. An asset explore
 * returned no vault for gets no row — nothing is invented.
 */
export function pickVaultPerAsset(vaults: EarnVault[] | null, suppliedByVault: Record<string, number>): EarnVault[] | null {
  if (!vaults) return null;
  const rows: EarnVault[] = [];
  for (const asset of ["USDC", "EURC"]) {
    const candidates = vaults.filter((v) => v.asset === asset);
    if (candidates.length === 0) continue;
    const held = candidates
      .filter((v) => (suppliedByVault[v.vaultAddress] ?? 0) > 0)
      .sort((a, b) => (suppliedByVault[b.vaultAddress] ?? 0) - (suppliedByVault[a.vaultAddress] ?? 0));
    const byApy = [...candidates].sort((a, b) => (b.apy ?? -1) - (a.apy ?? -1));
    rows.push(held[0] ?? byApy[0]);
  }
  return rows;
}

/** 4.2 -> "4.2%"; undefined (kit returned no APY) -> "—". */
export function formatEarnApy(apy: number | undefined): string {
  return apy === undefined ? "—" : `${apy.toFixed(1)}%`;
}

function toNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

/** The vault's asset as the kit returned it — a plain symbol, or an object that carries one. */
function readVaultAsset(v: any): unknown {
  const assetRaw = v?.asset ?? v?.token ?? v?.underlyingAsset ?? v?.assetSymbol;
  return assetRaw && typeof assetRaw === "object" ? assetRaw.symbol ?? assetRaw.name : assetRaw;
}

function normalizeVault(v: any): EarnVault | null {
  const vaultAddress = v?.vaultAddress ?? v?.address ?? v?.vault?.address;
  const asset = readVaultAsset(v);
  // Without an address we can't drive deposit/withdraw for this row; without
  // an asset symbol we can't label or filter it — either way, drop the row
  // rather than render something unusable.
  if (!vaultAddress || !asset) return null;

  const apyRaw = toNumber(v?.currentApy ?? v?.apy ?? v?.netApy ?? v?.apr);
  // Some SDKs return APY as a 0-1 fraction, others as a whole percentage —
  // normalize to a whole percentage for display only when it looks like a
  // fraction; never invent a value when the field is absent. A 0 (null or
  // genuinely zero) is treated as "no APY to show", not "0.00% APY".
  const apy = apyRaw === undefined || apyRaw === 0 ? undefined : apyRaw > 0 && apyRaw < 1 ? apyRaw * 100 : apyRaw;

  return {
    vaultAddress: String(vaultAddress),
    asset: String(asset).toUpperCase(),
    apy,
    // Only a real, non-empty string is kept — anything else (absent, an object) is undefined, never stringified.
    protocol: (() => {
      const raw = v?.protocol ?? v?.protocolName ?? v?.curator;
      return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : undefined;
    })(),
    guarded: !!(v?.guarded ?? v?.isGuarded ?? v?.circleGuarded ?? v?.isCircleGuarded),
  };
}

export async function exploreEarnVaults(): Promise<EarnVault[]> {
  const kit = getKit();
  const result = await (kit as any).earn.exploreVaults({
    chain: EARN_ARC_CHAIN,
    sortBy: "apy",
  });
  const vaults: any[] = result?.vaults ?? [];

  // Diagnostic: exactly what exploreVaults returned, per vault — asset
  // symbol, raw APY, vault address — and nothing else. Logged BEFORE any
  // filtering so a vault the list would drop still shows up here.
  for (const v of vaults) {
    console.log("[earn] explore vault", {
      asset: readVaultAsset(v),
      apy: v?.currentApy ?? v?.apy ?? v?.netApy ?? v?.apr,
      vaultAddress: v?.vaultAddress ?? v?.address ?? v?.vault?.address,
    });
  }
  if (vaults.length > 0 && vaults.every((v) => String(readVaultAsset(v)).toUpperCase() === "USDC")) {
    console.log("[earn] explore: every vault is USDC — no EURC vault was returned");
  }

  return vaults.map(normalizeVault).filter((v): v is EarnVault => v !== null);
}

type AppKitAdapter = Awaited<ReturnType<typeof buildAppKitViemAdapter>>;

export async function depositToEarnVault(params: { adapter: AppKitAdapter; vaultAddress: string; amount: string }) {
  const kit = getKit();
  return (kit as any).earn.deposit({
    from: { adapter: params.adapter, chain: EARN_ARC_CHAIN },
    vaultAddress: params.vaultAddress,
    amount: params.amount,
  });
}

export async function withdrawFromEarnVault(params: { adapter: AppKitAdapter; vaultAddress: string; amount: string }) {
  const kit = getKit();
  return (kit as any).earn.withdraw({
    from: { adapter: params.adapter, chain: EARN_ARC_CHAIN },
    vaultAddress: params.vaultAddress,
    amount: params.amount,
  });
}

/**
 * Best-effort — some App Kit versions may not expose getPosition yet, or
 * it may throw for a wallet with no position in this vault. Never
 * fabricates a position: any failure or missing method just means the UI
 * doesn't show a vault-shares row, not that it shows a fake balance.
 */
export async function getEarnPosition(params: { adapter: AppKitAdapter; vaultAddress: string }): Promise<EarnPosition | null> {
  const kit = getKit();
  if (typeof (kit as any)?.earn?.getPosition !== "function") return null;
  try {
    const position = await (kit as any).earn.getPosition({
      from: { adapter: params.adapter, chain: EARN_ARC_CHAIN },
      vaultAddress: params.vaultAddress,
    });
    return {
      currentBalance: position?.currentBalance,
      shares: position?.shares,
    };
  } catch {
    return null;
  }
}
