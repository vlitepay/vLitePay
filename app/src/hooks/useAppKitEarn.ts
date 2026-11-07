"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import type { EIP1193Provider } from "viem";
import {
  exploreEarnVaults,
  depositToEarnVault,
  withdrawFromEarnVault,
  getEarnPosition,
  EarnVault,
  EarnPosition,
} from "@/lib/appKitEarn";
import { buildAppKitViemAdapter as buildViemAdapter } from "@/lib/appKitSwap";
import { getCircleSession } from "@/lib/circleSession";
import { ensureFreshCircleSession, refreshBeforeRetry } from "@/lib/circleTokenRefresh";
import { runCircleSdkChallenge } from "@/lib/circleConnector";
import { isArcRpcFailure } from "@/lib/arc-rpc";
import {
  CircleSessionExpiredError,
  describeWalletWriteError,
  hasDeadTokenMarker,
  hasDeviceIdMarker,
  ARC_TOKEN_READ_MESSAGE,
  hasHardAuthMarker,
  isDeadCircleSession,
  looksLikeRpcEndpointError,
  looksLikeUnsupportedTokenRead,
  isRetryableBeforeSigning,
  isUserRejection,
  CANCELLED_MESSAGE,
  NETWORK_BUSY_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
} from "@/lib/circleErrors";

export interface EarnActionResult {
  txHash: string;
  explorerUrl: string;
  vaultAddress: string;
  amount: string;
}

/**
 * App Kit can reject Earn deposit/withdraw with its own raw text in two
 * shapes we never want shown verbatim:
 *   - an execution-status failure, e.g. `Transaction reverted on
 *     circle-ucw: transaction FAILED: {"state":"FAILED"}`
 *   - an input/parameter-validation error, e.g. `Invalid earn parameters:
 *     Unrecognized key 'allowanceStrategy'`
 * describeCircleWriteError's fallback would otherwise show either
 * verbatim (it only rewrites its own known stale-session/RPC-noise
 * patterns). Checked narrowly so a real, different error keeps its own
 * specific message, per describeCircleWriteError's own doc comment.
 */
function looksLikeRawKitError(message: string): boolean {
  const lower = message.toLowerCase();
  const isUcwFailure = lower.includes("circle-ucw") && lower.includes("failed");
  const isInputError =
    lower.includes("invalid earn parameters") || lower.includes("unrecognized key") || lower.includes("invalid input");
  return isUcwFailure || isInputError;
}

function describeAppKitEarnError(err: unknown, action: "deposit" | "withdraw"): string {
  const fallback = action === "deposit" ? "Deposit couldn't be completed." : "Withdrawal couldn't be completed.";
  const message = err instanceof Error ? err.message : String(err ?? "");
  // Same order as Send (lib/circleErrors.ts): cancel → dead session → real network/RPC → raw kit text → stale auth → anything else.
  // The kit's RPC_ENDPOINT_ERROR reports code 4001 — also the "user rejected" code — so it is never read as a cancel.
  if (!looksLikeRpcEndpointError(err) && isUserRejection(err)) return CANCELLED_MESSAGE;
  if (isDeadCircleSession(err)) return SESSION_EXPIRED_MESSAGE;
  // Circle's explicit invalid/expired userToken (INPUT-fatal / 1098) is auth — never "Network busy", even if viem wrapped it.
  if (hasDeadTokenMarker(err)) return SESSION_EXPIRED_MESSAGE;
  // INPUT_UNSUPPORTED_TOKEN (1006) — in practice a failed decimals() read of Arc USDC (0x3600…0000, a real 6-decimals token) —
  // is a failed token READ, not "network busy" and not a bad token. Checked before the generic RPC line below.
  if (!hasHardAuthMarker(err) && looksLikeUnsupportedTokenRead(err)) return ARC_TOKEN_READ_MESSAGE;
  // Any other RPC failure is never a token problem — show the friendly line only.
  if (!hasHardAuthMarker(err) && (looksLikeRpcEndpointError(err) || isArcRpcFailure(message))) return NETWORK_BUSY_MESSAGE;
  if (!hasHardAuthMarker(err) && looksLikeRawKitError(message)) return fallback;
  return describeWalletWriteError(err, fallback);
}

/**
 * Loads exploreVaults() once on mount — USDC/EURC only, per project
 * scope (cirBTC, if the kit ever returned one, is filtered out here, not
 * upstream in lib/appKitEarn.ts, so that file stays a faithful mirror of
 * the SDK). An empty result is a real, valid state (no live vaults on
 * testnet yet) — never backfilled with mock rows.
 */
export function useEarnVaults() {
  const [vaults, setVaults] = useState<EarnVault[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const all = await exploreEarnVaults();
      setVaults(all.filter((v) => v.asset === "USDC" || v.asset === "EURC"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load Earn vaults right now.");
      setVaults(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { vaults, loading, error, reload: load };
}

/**
 * Pre-sign: silently refresh a stale Circle session, then start the request. If the START fails (network/5xx or a stale token)
 * before any signing challenge reached the person, refresh once more and start it once more. Once a challenge has been handed
 * over (PIN may be entered), a failure is never auto-retried — that could double-submit. Same pattern as useAppKitSwap.ts.
 */
async function runCircleDigitalWalletEarnRequest(url: string, body: Record<string, unknown>): Promise<EarnActionResult> {
  await ensureFreshCircleSession();
  let retried = false;
  let retriedRead = false;
  while (true) {
    let challengeSeen = false;
    try {
      // Always send the CURRENT token — a refresh may have replaced the one the caller captured.
      const userToken = getCircleSession()?.userToken ?? body.userToken;
      return await runCircleDigitalWalletEarnRequestOnce(url, { ...body, userToken }, () => {
        challengeSeen = true;
      });
    } catch (err) {
      // A failed Arc token/RPC read (decimals() / RPC_ENDPOINT_ERROR) before any signing prompt: the server already retried it
      // twice; try once more from here after a short pause. Nothing was signed, so this can't double-submit.
      if (!challengeSeen && !retriedRead && (looksLikeUnsupportedTokenRead(err) || looksLikeRpcEndpointError(err))) {
        retriedRead = true;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
      // Refreshed, retried, and Circle still refuses the fresh token as unauthorized/invalid → auth really is dead.
      // Refreshed, retried, and Circle still refuses the fresh token as unauthorized/invalid/"device ID not found" — a refresh can't
      // repair that, and "Try again" would loop forever → "Session expired. Sign in again." for this action only. The stored session is
      // never cleared here (only a dead REFRESH does that) and nobody is signed out.
      if (retried && !challengeSeen && (hasHardAuthMarker(err) || hasDeadTokenMarker(err) || hasDeviceIdMarker(err))) throw new CircleSessionExpiredError();
      if (retried || challengeSeen || !isRetryableBeforeSigning(err)) throw err;
      retried = true;
      await refreshBeforeRetry();
    }
  }
}

/** Consumes /api/earn/{deposit,withdraw}'s streamed NDJSON events, solving each Circle signing challenge via the existing SDK flow — same shape as useAppKitSwap.ts's runCircleDigitalWalletExecute. */
async function runCircleDigitalWalletEarnRequestOnce(url: string, body: Record<string, unknown>, onChallenge: () => void): Promise<EarnActionResult> {
  // Watchdog: if the server sends nothing at all for 60s (not even a signing challenge), stop waiting and report a network
  // problem instead of leaving the spinner running. It stops at the first event — after that it's the user's own PIN time.
  const ac = new AbortController();
  const watchdog = setTimeout(() => ac.abort(), 60_000);
  try {
    return await readEarnStream(url, body, onChallenge, ac.signal, () => clearTimeout(watchdog));
  } catch (e) {
    if (ac.signal.aborted && (e as { name?: string } | null)?.name === "AbortError") {
      throw new Error("Network request failed — timed out waiting for Arc");
    }
    throw e;
  } finally {
    clearTimeout(watchdog);
  }
}

async function readEarnStream(
  url: string,
  body: Record<string, unknown>,
  onChallenge: () => void,
  signal: AbortSignal,
  onFirstEvent: () => void
): Promise<EarnActionResult> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    if ([408, 425, 429, 500, 502, 503, 504].includes(res.status)) {
      throw new Error(`Network request failed (HTTP ${res.status}): ${data?.error || "server unavailable"}`);
    }
    throw new Error(data?.error || "Request couldn't be started.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: (EarnActionResult & { ok?: boolean }) | null = null;
  let streamError: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      if (!line) continue;

      const event = JSON.parse(line);
      onFirstEvent();
      if (event.type === "challenge" && event.challengeId) {
        onChallenge();
        await runCircleSdkChallenge(event.challengeId);
      } else if (event.type === "result") {
        finalResult = event;
      } else if (event.type === "error") {
        streamError = event.error || "Request couldn't be completed.";
      }
    }
  }

  if (streamError) throw new Error(streamError);
  if (!finalResult?.txHash) {
    throw new Error("Request did not return a transaction hash — treating this as failed, not successful.");
  }
  return finalResult;
}

export function useAppKitEarn() {
  const { address, connector } = useAccount();
  const isCircleDigitalWallet = connector?.id === "circle-email";

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EarnActionResult | null>(null);
  const [position, setPosition] = useState<EarnPosition | null>(null);
  // Only the latest loadPosition call may write `position`, so a slow read for
  // a previously selected vault can't land under a newly selected one.
  const positionReqId = useRef(0);

  const loadPosition = useCallback(
    async (vaultAddress: string) => {
      const reqId = ++positionReqId.current;
      setPosition(null);
      try {
        if (isCircleDigitalWallet) {
          const session = getCircleSession();
          if (!session) return;
          const res = await fetch("/api/earn/position", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ vaultAddress, userToken: session.userToken, address }),
          });
          const data = await res.json().catch(() => ({}));
          if (reqId === positionReqId.current) setPosition(data?.position ?? null);
        } else {
          if (!connector) return;
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildViemAdapter(provider);
          const pos = await getEarnPosition({ adapter, vaultAddress });
          if (reqId === positionReqId.current) setPosition(pos);
        }
      } catch {
        // Best-effort — see lib/appKitEarn.ts's getEarnPosition comment.
        if (reqId === positionReqId.current) setPosition(null);
      }
    },
    [connector, isCircleDigitalWallet, address]
  );

  const deposit = useCallback(
    async (vaultAddress: string, amount: string) => {
      setError(null);
      setBusy(true);
      try {
        let actionResult: EarnActionResult;
        if (isCircleDigitalWallet) {
          const session = getCircleSession();
          if (!session) throw new CircleSessionExpiredError();
          if (!address) throw new CircleSessionExpiredError();
          actionResult = await runCircleDigitalWalletEarnRequest("/api/earn/deposit", {
            vaultAddress,
            amount,
            userToken: session.userToken,
            address,
          });
        } else {
          if (!connector) throw new Error("Connect a wallet first.");
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildViemAdapter(provider);
          const raw = (await depositToEarnVault({ adapter, vaultAddress, amount })) as any;
          const txHash = raw?.txHash;
          if (!txHash) {
            setError("Deposit did not return a transaction hash — treating this as failed, not successful.");
            return null;
          }
          actionResult = { txHash, explorerUrl: raw?.explorerUrl ?? `https://testnet.arcscan.app/tx/${txHash}`, vaultAddress, amount };
        }
        setResult(actionResult);
        return actionResult;
      } catch (err) {
        setError(describeAppKitEarnError(err, "deposit"));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [address, connector, isCircleDigitalWallet]
  );

  const withdraw = useCallback(
    async (vaultAddress: string, amount: string) => {
      setError(null);
      setBusy(true);
      try {
        let actionResult: EarnActionResult;
        if (isCircleDigitalWallet) {
          const session = getCircleSession();
          if (!session) throw new CircleSessionExpiredError();
          if (!address) throw new CircleSessionExpiredError();
          actionResult = await runCircleDigitalWalletEarnRequest("/api/earn/withdraw", {
            vaultAddress,
            amount,
            userToken: session.userToken,
            address,
          });
        } else {
          if (!connector) throw new Error("Connect a wallet first.");
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildViemAdapter(provider);
          const raw = (await withdrawFromEarnVault({ adapter, vaultAddress, amount })) as any;
          const txHash = raw?.txHash;
          if (!txHash) {
            setError("Withdrawal did not return a transaction hash — treating this as failed, not successful.");
            return null;
          }
          actionResult = { txHash, explorerUrl: raw?.explorerUrl ?? `https://testnet.arcscan.app/tx/${txHash}`, vaultAddress, amount };
        }
        setResult(actionResult);
        return actionResult;
      } catch (err) {
        setError(describeAppKitEarnError(err, "withdraw"));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [address, connector, isCircleDigitalWallet]
  );

  const reset = useCallback(() => {
    setResult(null);
    setError(null);
  }, []);

  return { deposit, withdraw, busy, error, result, position, loadPosition, reset, isCircleDigitalWallet };
}

/**
 * Read-only positions for every given vault at once (Home's Earn rows) —
 * same two read paths as useAppKitEarn().loadPosition (Circle Digital
 * Wallets via /api/earn/position, WalletConnect/injected via the client
 * kit), keyed by vaultAddress. A failed/absent read is `null`, never a
 * fabricated balance. Never signs or writes anything.
 */
export function useEarnPositions(vaults: EarnVault[] | null) {
  const { address, connector, isConnected } = useAccount();
  const isCircleDigitalWallet = connector?.id === "circle-email";
  const [positions, setPositions] = useState<Record<string, EarnPosition | null>>({});

  const vaultKey = (vaults ?? []).map((v) => v.vaultAddress).join(",");

  const refresh = useCallback(async () => {
    if (!isConnected || !vaults || vaults.length === 0) {
      setPositions({});
      return;
    }
    const entries = await Promise.all(
      vaults.map(async (v): Promise<[string, EarnPosition | null]> => {
        try {
          if (isCircleDigitalWallet) {
            const session = getCircleSession();
            if (!session) return [v.vaultAddress, null];
            const res = await fetch("/api/earn/position", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ vaultAddress: v.vaultAddress, userToken: session.userToken, address }),
            });
            const data = await res.json().catch(() => ({}));
            return [v.vaultAddress, data?.position ?? null];
          }
          if (!connector) return [v.vaultAddress, null];
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildViemAdapter(provider);
          return [v.vaultAddress, await getEarnPosition({ adapter, vaultAddress: v.vaultAddress })];
        } catch {
          return [v.vaultAddress, null];
        }
      })
    );
    setPositions(Object.fromEntries(entries));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultKey, isConnected, connector?.id, address, isCircleDigitalWallet]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { positions, refresh };
}
