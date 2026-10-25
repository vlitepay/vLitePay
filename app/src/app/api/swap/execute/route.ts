import { NextRequest } from "next/server";
import { APPKIT_SWAP_TOKENS, AppKitSwapToken } from "@/lib/constants";
import {
  addressForRead,
  buildCircleUserWalletAdapter,
  executeAppKitSwapForCircleWallet,
  isAppKitCircleAdapterConfigured,
  readArcTokenBalance,
  withRpcRetry,
  serverErrorText,
} from "@/lib/appKitSwapServer";
import {
  SWAP_FAILED_MESSAGE,
  SWAP_UNCONFIRMED_MESSAGE,
  isBatchAlreadySubmitted,
  isExplicitSwapFailure,
  pickTxHash,
  settleAcceptedSwap,
} from "@/lib/swapSettlement";

// Circle Digital Wallets only. This is a genuinely long-running request —
// App Kit's server-side adapter creates a Circle challenge mid-swap, the
// client has to solve it via the SDK's PIN/biometric modal in the
// browser, and this handler keeps the connection open the whole time,
// streaming events out as they happen rather than blocking silently:
//   {"type":"challenge","challengeId":"..."}  — as soon as App Kit creates it
//   {"type":"result", ok:true, txHash, ...}   — only once a real txHash exists
//   {"type":"error","error":"..."}            — any failure, at any point
// Allow more time than the default serverless limit for the PIN prompt +
// on-chain confirmation to complete.
export const maxDuration = 120;

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(req: NextRequest) {
  if (!isAppKitCircleAdapterConfigured()) {
    return jsonError("Circle API key not configured on this environment yet.", 501);
  }

  const body = await req.json().catch(() => null);
  const { tokenIn, tokenOut, amountIn, stopLimit, userToken, expectedOut } = body ?? {};

  if (!APPKIT_SWAP_TOKENS.includes(tokenIn) || !APPKIT_SWAP_TOKENS.includes(tokenOut)) {
    return jsonError("tokenIn/tokenOut must be USDC, EURC, or cirBTC.", 400);
  }
  if (tokenIn === tokenOut) {
    return jsonError("tokenIn and tokenOut must differ.", 400);
  }
  if (!amountIn || typeof amountIn !== "string" || Number(amountIn) <= 0) {
    return jsonError("amountIn must be a positive amount string.", 400);
  }
  if (!userToken || typeof userToken !== "string") {
    return jsonError("No live Circle session — this route is for Circle Digital Wallets only.", 401);
  }

  const encoder = new TextEncoder();
  let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      streamController = controller;
    },
  });

  function send(event: Record<string, unknown>) {
    streamController?.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
  }

  (async () => {
    try {
      // Once a challenge has been sent the user may be mid-PIN — from then on nothing is retried server-side.
      let challengeSent = false;
      const adapter = await buildCircleUserWalletAdapter({
        userToken,
        knownArcUsdcDecimals: true, // Arc USDC's decimals() is a constant 6 — a failing RPC read of it must not fail USDC-side swaps
        onChallenge: ({ challengeId }) => {
          challengeSent = true;
          // Pushed to the client immediately — it solves this via the
          // existing Circle SDK PIN/biometric flow (same mechanism Send/
          // P2P use), not a new/second OTP UI.
          send({ type: "challenge", challengeId });
        },
      });

      // Destination-token balance before the swap, so a swap the kit accepted but returned no tx hash for can still be proven
      // by the balance rising. Best-effort: if this can't be read, that proof is simply unavailable.
      let wallet: string | null = null;
      let before: number | null = null;
      try {
        wallet = await addressForRead(undefined, userToken);
        if (wallet) before = await readArcTokenBalance(wallet, tokenOut as AppKitSwapToken);
      } catch {
        before = null;
      }

      let result: any = null;
      let execError: unknown = null;
      try {
        result = await withRpcRetry(
          () =>
            executeAppKitSwapForCircleWallet({
              adapter,
              tokenIn: tokenIn as AppKitSwapToken,
              tokenOut: tokenOut as AppKitSwapToken,
              amountIn,
              stopLimit: typeof stopLimit === "string" ? stopLimit : undefined,
            }),
          () => challengeSent
        );
      } catch (err) {
        execError = err;
      }

      const amountOutFallback = typeof expectedOut === "string" ? expectedOut : undefined;

      if (execError) {
        // The kit threw. Only code 3002 ("batch already submitted") is not a failure: that swap WAS accepted, so it is never
        // re-submitted — its batch / the destination balance is checked until it confirms, fails, or times out with no credit.
        if (!isBatchAlreadySubmitted(execError)) throw execError;
        const settlement = await settleAcceptedSwap({
          result: null,
          error: execError,
          before,
          readAfter: () => readArcTokenBalance(wallet as string, tokenOut as AppKitSwapToken),
          expectedOut: amountOutFallback,
          stopLimit: typeof stopLimit === "string" ? stopLimit : undefined,
          creditTimeoutMs: 40_000,
        });
        if (settlement?.ok) {
          send({
            type: "result",
            ok: true,
            engine: "appkit",
            settled: settlement.via,
            txHash: settlement.txHash,
            explorerUrl: settlement.txHash ? `https://testnet.arcscan.app/tx/${settlement.txHash}` : "",
            tokenIn,
            tokenOut,
            amountIn,
            amountOut: settlement.amountOut ?? amountOutFallback,
          });
        } else {
          send({ type: "error", error: settlement && settlement.reason === "failed" ? SWAP_FAILED_MESSAGE : SWAP_UNCONFIRMED_MESSAGE });
        }
      } else if (isExplicitSwapFailure(result)) {
        // Red only for an explicit failure status.
        send({ type: "error", error: SWAP_FAILED_MESSAGE });
      } else {
        // The kit returned without throwing after the user confirmed → success, with or without a hash. No hash = no explorer link.
        const txHash = pickTxHash(result);
        send({
          type: "result",
          ok: true,
          engine: "appkit",
          settled: txHash ? "tx" : "kit",
          txHash,
          explorerUrl: result?.explorerUrl ?? (txHash ? `https://testnet.arcscan.app/tx/${txHash}` : ""),
          tokenIn: result?.tokenIn ?? tokenIn,
          tokenOut: result?.tokenOut ?? tokenOut,
          amountIn: result?.amountIn ?? amountIn,
          amountOut: result?.amountOut ?? amountOutFallback,
        });
      }
    } catch (err) {
      console.error("[swap/execute] failed:", err);
      send({ type: "error", error: serverErrorText(err, "Swap couldn't be completed.") });
    } finally {
      try {
        streamController?.close();
      } catch {
        // already closed
      }
    }
  })();

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
