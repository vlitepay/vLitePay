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
import {
  SWAP_FAILED_MESSAGE,
  SWAP_UNCONFIRMED_MESSAGE,
  SwapStreamEndedError,
  creditThreshold,
  creditedEnough,
  isBatchAlreadySubmitted,
  isExplicitSwapFailure,
  pickTxHash,
  readTokenUnits,
  settleAcceptedSwap,
} from "@/lib/swapSettlement";
import {
  CircleSessionExpiredError,
  describeWalletWriteError,
  ARC_TOKEN_READ_MESSAGE,
  hasDeadTokenMarker,
  hasDeviceIdMarker,
  hasHardAuthMarker,
  isDeadCircleSession,
  looksLikeBareRpcWrapper,
  looksLikeRealNetworkError,
  looksLikeRpcEndpointError,
  looksLikeUnsupportedTokenRead,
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
  // A failed token READ (decimals() / INPUT_UNSUPPORTED_TOKEN 1006 — e.g. USDC on Arc) is not a network timeout and not a bad
  // token: it gets its own line, checked before the generic RPC line below.
  if (!hasHardAuthMarker(err) && looksLikeUnsupportedTokenRead(err)) return ARC_TOKEN_READ_MESSAGE;
  // "Network busy" only for real network failures: timeouts, 429/5xx, an RPC endpoint failure. Never for a swap that settled.
  if (
    !hasHardAuthMarker(err) &&
    (looksLikeRpcEndpointError(err) || looksLikeRealNetworkError(err) || isArcRpcFailure(err instanceof Error ? err.message : String(err ?? "")))
  ) {
    return NETWORK_BUSY_MESSAGE;
  }
  // viem's bare "unknown RPC error" wrapper with no readable cause proves nothing about the network.
  if (!hasHardAuthMarker(err) && looksLikeBareRpcWrapper(err)) return "Couldn't complete. Try again.";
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
interface ExecuteControl {
  /** Called each time the user finishes a signing challenge — the cue to start watching the destination balance. */
  onChallengeSolved?: () => void;
  /** Aborts the stream once success has been proven another way (the destination balance rose). */
  signal?: AbortSignal;
}

async function runCircleDigitalWalletExecute(body: Record<string, unknown>, control?: ExecuteControl): Promise<AppKitSwapResult> {
  await ensureFreshCircleSession();
  let retried = false;
  let retriedRead = false;
  while (true) {
    let challengeSeen = false;
    try {
      // Always send the CURRENT token — a refresh may have replaced the one the caller captured.
      const userToken = getCircleSession()?.userToken ?? body.userToken;
      return await runCircleDigitalWalletExecuteOnce(
        { ...body, userToken },
        () => {
          challengeSeen = true;
        },
        control
      );
    } catch (err) {
      // A failed Arc token/RPC read before any signing prompt: the server already retried it; once more from here after a short
      // pause. Nothing was signed, so this can't double-submit.
      if (!challengeSeen && !retriedRead && (looksLikeUnsupportedTokenRead(err) || looksLikeRpcEndpointError(err))) {
        retriedRead = true;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }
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

/** Consumes /api/swap/execute's streamed NDJSON events, solving each Circle signing challenge as it arrives via the existing SDK flow. */
async function runCircleDigitalWalletExecuteOnce(
  body: Record<string, unknown>,
  onChallenge: () => void,
  control?: ExecuteControl
): Promise<AppKitSwapResult> {
  const res = await fetch("/api/swap/execute", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: control?.signal,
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
  let challengeSeenHere = false;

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
        challengeSeenHere = true;
        await runCircleSdkChallenge(event.challengeId);
        control?.onChallengeSolved?.();
      } else if (event.type === "result") {
        finalResult = event;
      } else if (event.type === "error") {
        streamError = event.error || "Swap couldn't be completed.";
      }
    }
  }

  if (streamError) throw new Error(streamError);
  // A result event IS the success signal (a hash is optional). A stream that ends with neither a result nor an error was cut
  // (e.g. the connection dropped) — that is reported as an interruption, and verified by balance if the user already confirmed.
  if (!finalResult) throw new SwapStreamEndedError(challengeSeenHere);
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
        // Destination balance before the swap — only used to verify a swap whose result never arrived (stream cut) or code
        // 3002. Best-effort; if it can't be read that check is simply unavailable.
        const readClient = createPublicClient({ chain: arcTestnet, transport: http(ARC_RPC_URL_CLIENT) });
        let before: number | null = null;
        if (address) {
          try {
            before = await readTokenUnits(readClient, address, tokenOut);
          } catch {
            before = null;
          }
        }
        const verifyBy = async (error: unknown, provider?: EIP1193Provider, assumeAccepted = false) =>
          settleAcceptedSwap({
            result: null,
            error,
            assumeAccepted,
            before,
            readAfter: () => readTokenUnits(readClient, address as string, tokenOut),
            getBatchStatus: provider ? (id) => (provider as any).request({ method: "wallet_getCallsStatus", params: [id] }) : undefined,
            expectedOut: quote?.estimatedOutput?.amount,
            stopLimit: quote?.stopLimit?.amount,
          });
        // Proof by batch/balance → a normal success result; a failed batch, or a timeout with no credit → the only red errors here.
        const fromSettlement = (s: Awaited<ReturnType<typeof verifyBy>>): AppKitSwapResult | null => {
          if (s?.ok) {
            return {
              tokenIn,
              tokenOut,
              amountIn: amountDecimal,
              amountOut: s.amountOut ?? quote?.estimatedOutput?.amount ?? "—",
              txHash: s.txHash,
              explorerUrl: s.txHash ? `https://testnet.arcscan.app/tx/${s.txHash}` : "",
              fees: [],
              settled: s.via,
            };
          }
          setError(s && s.reason === "failed" ? SWAP_FAILED_MESSAGE : SWAP_UNCONFIRMED_MESSAGE);
          return null;
        };

        let swapResult: AppKitSwapResult | null;

        if (isCircleDigitalWallet) {
          const session = getCircleSession();
          if (!session) throw new CircleSessionExpiredError();
          // Success must not wait on the kit's own (slow) settlement polling: once the user has confirmed, the destination balance is
          // watched, and a credit of about the quoted amount ends the wait right away. The kit's result still wins if it comes first.
          const abort = new AbortController();
          let watchTimer: ReturnType<typeof setInterval> | null = null;
          let resolveCredit: (delta: number) => void = () => {};
          const credited = new Promise<number>((resolve) => {
            resolveCredit = resolve;
          });
          const startWatch = () => {
            if (watchTimer || before === null || !address) return;
            const startBalance = before;
            const threshold = creditThreshold(quote?.estimatedOutput?.amount, quote?.stopLimit?.amount);
            let inFlight = false;
            watchTimer = setInterval(async () => {
              if (inFlight) return;
              inFlight = true;
              try {
                const delta = (await readTokenUnits(readClient, address, tokenOut)) - startBalance;
                if (creditedEnough(delta, threshold)) resolveCredit(delta);
              } catch {
                // a failed read just means "not yet"
              } finally {
                inFlight = false;
              }
            }, 3_000);
          };
          const stopWatch = () => {
            if (watchTimer) clearInterval(watchTimer);
            watchTimer = null;
          };
          try {
            const kitRun = runCircleDigitalWalletExecute(
              {
                tokenIn,
                tokenOut,
                amountIn: amountDecimal,
                userToken: session.userToken,
                // Only used server-side to verify a credit after code 3002; never part of the swap itself.
                expectedOut: quote?.estimatedOutput?.amount,
              },
              { onChallengeSolved: startWatch, signal: abort.signal }
            );
            kitRun.catch(() => {}); // if the credit wins, the aborted stream's rejection is expected
            const winner = await Promise.race([
              kitRun.then((r) => ({ kind: "kit" as const, r })),
              credited.then((delta) => ({ kind: "credit" as const, delta })),
            ]);
            if (winner.kind === "kit") {
              swapResult = winner.r;
            } else {
              abort.abort();
              swapResult = {
                tokenIn,
                tokenOut,
                amountIn: amountDecimal,
                amountOut: String(Number(winner.delta.toFixed(8))),
                txHash: "",
                explorerUrl: "",
                fees: [],
                settled: "balance",
              };
            }
          } catch (e) {
            // The result never arrived but the user had already confirmed: the swap may have gone through — check, don't guess.
            if (e instanceof SwapStreamEndedError && e.afterChallenge) swapResult = fromSettlement(await verifyBy(e, undefined, true));
            else throw e;
          } finally {
            stopWatch();
          }
        } else {
          if (!connector) throw new Error("Connect a wallet first.");
          const provider = (await connector.getProvider()) as EIP1193Provider;
          const adapter = await buildAppKitViemAdapter(provider);

          let kitResult: AppKitSwapResult | null = null;
          let kitError: unknown = null;
          try {
            kitResult = await executeAppKitSwap({ adapter, tokenIn, tokenOut, amountIn: amountDecimal });
          } catch (e) {
            kitError = e;
          }

          if (kitError) {
            // Only code 3002 ("batch already submitted") isn't a failure: it was accepted, so it is never re-submitted —
            // its batch / the destination balance is checked until it confirms, fails, or times out with no credit.
            if (!isBatchAlreadySubmitted(kitError)) throw kitError; // a genuine failure — handled exactly as before
            swapResult = fromSettlement(await verifyBy(kitError, provider));
          } else if (isExplicitSwapFailure(kitResult)) {
            setError(SWAP_FAILED_MESSAGE); // red only for an explicit failure status
            return null;
          } else {
            // The kit returned without throwing after the user confirmed → success, with or without a hash.
            const txHash = pickTxHash(kitResult);
            swapResult = {
              ...(kitResult as AppKitSwapResult),
              txHash,
              explorerUrl: (kitResult as AppKitSwapResult)?.explorerUrl || (txHash ? `https://testnet.arcscan.app/tx/${txHash}` : ""),
              settled: txHash ? "tx" : "kit",
            };
          }
        }

        if (!swapResult) return null; // error already set above

        // A hash is optional — fill the receipt's amounts from the quote if the kit left them out.
        const finalResult: AppKitSwapResult = {
          ...swapResult,
          tokenIn: swapResult.tokenIn || tokenIn,
          tokenOut: swapResult.tokenOut || tokenOut,
          amountIn: swapResult.amountIn || amountDecimal,
          amountOut: swapResult.amountOut || quote?.estimatedOutput?.amount || "—",
          txHash: swapResult.txHash ?? "",
          explorerUrl: swapResult.explorerUrl ?? "",
          fees: swapResult.fees ?? [],
        };
        setResult(finalResult);
        return finalResult;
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
