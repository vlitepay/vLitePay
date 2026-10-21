import { NextRequest } from "next/server";
import { APPKIT_SWAP_TOKENS, AppKitSwapToken } from "@/lib/constants";
import {
  addressForRead,
  buildCircleUserWalletAdapter,
  executeAppKitSwapForCircleWallet,
  isAppKitCircleAdapterConfigured,
  readArcTokenBalance,
  serverErrorText,
} from "@/lib/appKitSwapServer";
import { SWAP_FAILED_MESSAGE, SWAP_UNCONFIRMED_MESSAGE, pickTxHash, settleAcceptedSwap } from "@/lib/swapSettlement";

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
      const adapter = await buildCircleUserWalletAdapter({
        userToken,
        onChallenge: ({ challengeId }) => {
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
        result = await executeAppKitSwapForCircleWallet({
          adapter,
          tokenIn: tokenIn as AppKitSwapToken,
          tokenOut: tokenOut as AppKitSwapToken,
          amountIn,
          stopLimit: typeof stopLimit === "string" ? stopLimit : undefined,
        });
      } catch (err) {
        execError = err;
      }

      // The kit's result has a hash → success exactly as before. Otherwise: a kit-accepted swap with no hash, or code 3002
      // ("batch already submitted" — never re-submitted), is confirmed by a confirmed batch status or the balance rising.
      const settlement = await settleAcceptedSwap({
        result,
        error: execError,
        before,
        readAfter: () => readArcTokenBalance(wallet as string, tokenOut as AppKitSwapToken),
        expectedOut: typeof expectedOut === "string" ? expectedOut : undefined,
        stopLimit: typeof stopLimit === "string" ? stopLimit : undefined,
        creditTimeoutMs: 40_000,
      });

      if (settlement === null) {
        if (execError) throw execError; // a genuine failure — handled exactly as before
        const txHash = pickTxHash(result);
        if (result?.progress?.status === "FAILED") {
          send({ type: "error", error: SWAP_FAILED_MESSAGE });
        } else {
          send({
            type: "result",
            ok: true,
            engine: "appkit",
            settled: "tx",
            txHash,
            explorerUrl: result?.explorerUrl ?? `https://testnet.arcscan.app/tx/${txHash}`,
            tokenIn: result?.tokenIn ?? tokenIn,
            tokenOut: result?.tokenOut ?? tokenOut,
            amountIn: result?.amountIn ?? amountIn,
            amountOut: result?.amountOut,
          });
        }
      } else if (settlement.ok) {
        send({
          type: "result",
          ok: true,
          engine: "appkit",
          settled: settlement.via,
          txHash: settlement.txHash,
          explorerUrl: settlement.txHash ? `https://testnet.arcscan.app/tx/${settlement.txHash}` : "",
          tokenIn: result?.tokenIn ?? tokenIn,
          tokenOut: result?.tokenOut ?? tokenOut,
          amountIn: result?.amountIn ?? amountIn,
          amountOut: result?.amountOut ?? settlement.amountOut ?? (typeof expectedOut === "string" ? expectedOut : undefined),
        });
      } else {
        // Only a failed status, or a timeout with no credit, is an error.
        send({ type: "error", error: settlement.reason === "failed" ? SWAP_FAILED_MESSAGE : SWAP_UNCONFIRMED_MESSAGE });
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
