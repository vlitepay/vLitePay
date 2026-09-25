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
 * top-level params below (exploreVaults/deposit/withdraw/getPosition) but
 * not every field on the returned EarnVaultInfo/EarnPositionInfo objects.
 * normalizeVault() below reads a short list of reasonable field-name
 * candidates (asset/token, apy/netApy/apr, protocol/protocolName/curator,
 * guarded/isGuarded/circleGuarded) and falls back to `undefined` for
 * anything not present — never a fabricated number or badge. Replace with
 * the exact field names once the shipped .d.ts is available to check.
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

function toNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

function normalizeVault(v: any): EarnVault | null {
  const vaultAddress = v?.vaultAddress ?? v?.address ?? v?.vault?.address;
  const asset = v?.asset ?? v?.token ?? v?.underlyingAsset ?? v?.assetSymbol;
  // Without an address we can't drive deposit/withdraw for this row; without
  // an asset symbol we can't label or filter it — either way, drop the row
  // rather than render something unusable.
  if (!vaultAddress || !asset) return null;

  const apyRaw = toNumber(v?.apy ?? v?.netApy ?? v?.apr);
  // Some SDKs return APY as a 0-1 fraction, others as a whole percentage —
  // normalize to a whole percentage for display only when it looks like a
  // fraction; never invent a value when the field is absent.
  const apy = apyRaw === undefined ? undefined : apyRaw > 0 && apyRaw < 1 ? apyRaw * 100 : apyRaw;

  return {
    vaultAddress: String(vaultAddress),
    asset: String(asset).toUpperCase(),
    apy,
    protocol: v?.protocol ?? v?.protocolName ?? v?.curator ?? undefined,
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
