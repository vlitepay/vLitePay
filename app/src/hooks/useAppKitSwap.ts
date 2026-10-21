"use client";

import { useCallback, useState } from "react";
import { useAccount } from "wagmi";
import { createPublicClient, http, type EIP1193Provider } from "viem";
import { AppKitSwapToken, arcTestnet } from "@/lib/constants";
import {
  buildAppKitViemAdapter,
  estimateAppKitSwap,
  executeAppKitSwap,
  AppKitSwapEstimate,
  AppKitSwapResult,
} from "@/lib/appKitSwap";
import { getCircleSession } from "@/lib/circleSession";
import { ensureFreshCircleSession, refreshBeforeRetry } from "@/lib/circleTokenRefresh";
import { runCircleSdkChallenge } from "@/lib/circleConnector";
import { ARC_RPC_URL_CLIENT, isArcRpcFailure } from "@/lib/arc-rpc";
import { SWAP_FAILED_MESSAGE, SWAP_UNCONFIRMED_MESSAGE, readTokenUnits, settleAcceptedSwap } from "@/lib/swapSettlement";
import {
  CircleSessionExpiredError,
  describeWalletWriteError,
  hasDeadTokenMarker,
  hasHardAuthMarker,
  isDeadCircleSession,
  isRetryableBeforeSigning,
  isUserRejection,
  CANCELLED_MESSAGE,
  NETWORK_BUSY_MESSAGE,
  SESSION_EXPIRED_MESSAGE,
} from "@/lib/circleErrors";

/**
 * App Kit Swap is available for any connected wallet now — WalletConnect/
 * injected wallets quote and execute entirely client-side against their
 * own EIP-1193 provider (lib/appKitSwap.ts); Circle Digital Wallets
 * (email/Google) go through /api/swap/estimate + /api/swap/execute, which
 * drive Circle's real user-controlled wallet adapter
 * (@circle-fin/adapter-circle-wallets/ucw/server) server-side and solve
 * the resulting signing challenge through the same SDK PIN/biometric flow
 * Send/P2P already use.
 */
export function useAppKitSwapAvailability() {
  const { isConnected } = useAccount();
  return { available: isConnected };
}

function describeAppKitSwapError(err: unknown): string {
  // Same order as Send (lib/circleErrors.ts): cancel → dead session → real network/RPC → stale auth → anything else.
  if (isUserRejection(err)) return CANCELLED_MESSAGE;
  if (isDeadCircleSession(err)) return SESSION_EXPIRED_MESSAGE;
  // Circle's explicit invalid/expired userToken (INPUT-fatal / 1098) is auth — never "Network busy", even if viem wrapped it.
  if (hasDeadTokenMarker(err)) return SESSION_EXPIRED_MESSAGE;
  // An RPC failure (incl. a failed decimals() read, even on Arc USDC's own address) is never a token problem — show the friendly line only.
  if (!hasHardAuthMarker(err) && isArcRpcFailure(err instanceof Error ? err.message : String(err ?? ""))) return NETWORK_BUSY_MESSAGE;
  const base = describeWalletWriteError(err, "Swap couldn't be completed.");
  const lower = base.toLowerCase();
  if (lower.includes("no route") || lower.includes("liquidity") || lower.includes("insufficient")) {
    return "No swap route available right now — Arc Testnet liquidity can be thin. Try again shortly.";
  }
  return base;
}

/**
 * Pre-sign: silently refresh a stale Circle session, then start the swap. If the START fails (network/5xx or a stale token)
 * before any signing challenge reached the person, refresh once more and start it once more. Once a challenge has been handed
 * over (PIN may be entered), a failure is never auto-retried — that could double-submit.
 */
async function runCircleDigitalWalletExecute(body: Record<string, unknown>): Promise<AppKitSwapResult> {
  await ensureFreshCircleSession();
  let retried = false;
  while (true) {
    let challengeSeen = false;
    try {
      // Always send the CURRENT token — a refresh may have replaced the one the caller captured.
      const userToken = getCircleSession()?.userToken ?? body.userToken;
      return await runCircleDigitalWalletExecuteOnce({ ...body, userToken }, () => {
        challengeSeen = true;
      });
    } catch (err) {
      // Refreshed, retried, and Circle still refuses the fresh token as unauthorized/invalid → auth really is dead.
      if (retried && !challengeSeen && (hasHardAuthMarker(err) || hasDeadTokenMarker(err))) throw new CircleSessionExpiredError();
      if (retried || challengeSeen || !isRetryableBeforeSigning(err)) throw err;
      retried = true;
      await refreshBeforeRetry();
    }
  }
}

/** Consumes /api/swap/execute's streamed NDJSON events, solving each Circle signing challenge as it arrives via the existing SDK flow. */
async function runCircleDigitalWalletExecuteOnce(body: Record<string, unknown>, onChallenge: () => void): Promise<AppKitSwapResult> {
  const res = await fetch("/api/swap/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    if ([408, 425, 429, 500, 502, 503, 504].includes(res.status)) {
      throw new Error(`Network request failed (HTTP ${res.status}): ${data?.error || "server unavailable"}`);
    }
    throw new Error(data?.error || "Swap couldn't be started.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: (AppKitSwapResult & { ok?: boolean }) | null = null;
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
      if (event.type === "challenge" && event.challengeId) {
        // Same Circle SDK PIN/biometric flow Send/P2P use — not a second
        // OTP UI. Solving it lets App Kit's own server-side polling
        // continue and eventually resolve kit.swap().
        onChallenge();
        await runCircleSdkChallenge(event.challengeId);
      } else if (event.type === "result") {
        finalResult = event;
      } else if (event.type === "error") {
        streamError = event.error || "Swap couldn't be completed.";
      }
    }
  }

  if (streamError) throw new Error(streamError);
  // The server has already proven success by a tx hash, a confirmed batch, or the destination balance rising (settled).
  if (!finalResult?.txHash && !finalResult?.settled) {
    throw new Error("Swap did not return a transaction hash — treating this as failed, not successful.");
  }
  return finalResult;
}

export function useAppKitSwap() {
  const { address, connector } = useAccount();
  const isCircleDigitalWallet = connector?.id === "circle-email";

  const [quote, setQuote] = useState<AppKitSwapEstimate | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AppKitSwapResult | null>(null);

  const getQuote = useCallback(
    async (tokenIn: AppKitSwapToken, tokenOut: AppKitSwapToken, amountDecimal: string) => {
      setError(null);
      setQuote(null);
      setResult(null);
      if (!amountDecimal || Number(amountDecimal) <= 0) return;

      setQuoting(true);
      try {
        if (isCircleDigitalWallet) {
          const session = getCircleSession();
          if (!session) throw new Error("No active Circle session — please sign in again.");
          const res = await fetch("/api/swap/estimate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tokenIn, tokenOut, amountIn: amountDecimal, userToken: session.userToken, address }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error || "Couldn't get a quote right now.");
          setQuote(data as AppKitSwapEstimate);
        } else {
          if (!connector) throw new Error("Connect a wallet first.");
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildAppKitViemAdapter(provider);
          const estimate = await estimateAppKitSwap({ adapter, tokenIn, tokenOut, amountIn: amountDecimal });
          setQuote(estimate);
        }
      } catch (err) {
        setError(describeAppKitSwapError(err));
      } finally {
        setQuoting(false);
      }
    },
    [connector, isCircleDigitalWallet, address]
  );

  const executeSwap = useCallback(
    async (tokenIn: AppKitSwapToken, tokenOut: AppKitSwapToken, amountDecimal: string) => {
      setError(null);
      setSwapping(true);
      try {
        let swapResult: AppKitSwapResult;

        if (isCircleDigitalWallet) {
          const session = getCircleSession();
          if (!session) throw new CircleSessionExpiredError();
          swapResult = await runCircleDigitalWalletExecute({
            tokenIn,
            tokenOut,
            amountIn: amountDecimal,
            userToken: session.userToken,
            // Only used server-side to verify a credit if the kit returns no tx hash; never part of the swap itself.
            expectedOut: quote?.estimatedOutput?.amount,
          });
        } else {
          if (!connector) throw new Error("Connect a wallet first.");
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildAppKitViemAdapter(provider);

          // Destination balance before the swap, to prove a kit-accepted swap that returns no tx hash (best-effort).
          const readClient = createPublicClient({ chain: arcTestnet, transport: http(ARC_RPC_URL_CLIENT) });
          let before: number | null = null;
          if (address) {
            try {
              before = await readTokenUnits(readClient, address, tokenOut);
            } catch {
              before = null;
            }
          }

          let kitResult: AppKitSwapResult | null = null;
          let kitError: unknown = null;
          try {
            kitResult = await executeAppKitSwap({ adapter, tokenIn, tokenOut, amountIn: amountDecimal });
          } catch (e) {
            kitError = e;
          }

          // A result with a tx hash → success as before. A kit-accepted swap with no hash, or code 3002 (batch already
          // submitted — never re-submitted), is confirmed by its batch status or by the balance rising.
          const settlement = await settleAcceptedSwap({
            result: kitResult,
            error: kitError,
            before,
            readAfter: () => readTokenUnits(readClient, address as string, tokenOut),
            getBatchStatus: (id) => (provider as any).request({ method: "wallet_getCallsStatus", params: [id] }),
            expectedOut: quote?.estimatedOutput?.amount,
            stopLimit: quote?.stopLimit?.amount,
          });

          if (settlement === null) {
            if (kitError) throw kitError; // a genuine failure — handled exactly as before
            if (kitResult?.progress?.status === "FAILED") {
              setError(SWAP_FAILED_MESSAGE);
              return null;
            }
            swapResult = kitResult as AppKitSwapResult;
          } else if (settlement.ok) {
            swapResult = {
              tokenIn,
              tokenOut,
              amountIn: amountDecimal,
              amountOut: kitResult?.amountOut ?? settlement.amountOut ?? quote?.estimatedOutput?.amount ?? "—",
              txHash: settlement.txHash,
              explorerUrl: settlement.txHash ? `https://testnet.arcscan.app/tx/${settlement.txHash}` : "",
              fees: kitResult?.fees ?? [],
              settled: settlement.via,
            };
          } else {
            // Only a failed status, or a timeout with no credit, is an error.
            setError(settlement.reason === "failed" ? SWAP_FAILED_MESSAGE : SWAP_UNCONFIRMED_MESSAGE);
            return null;
          }
        }

        // Never declare success without proof: a tx hash, or a confirmed batch / balance credit (settled).
        if (!swapResult?.txHash && !swapResult?.settled) {
          setError("Swap did not return a transaction hash — treating this as failed, not successful.");
          return null;
        }

        setResult(swapResult);
        return swapResult;
      } catch (err) {
        setError(describeAppKitSwapError(err));
        return null;
      } finally {
        setSwapping(false);
      }
    },
    [connector, isCircleDigitalWallet, address, quote]
  );

  const reset = useCallback(() => {
    setQuote(null);
    setResult(null);
    setError(null);
  }, []);

  return { quote, quoting, getQuote, executeSwap, swapping, error, result, reset };
}
