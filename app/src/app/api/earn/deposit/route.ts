import { NextRequest } from "next/server";
import {
  buildCircleUserWalletAdapter,
  depositToEarnVaultForCircleWallet,
  isAppKitCircleAdapterConfigured,
} from "@/lib/appKitEarnServer";
import { serverErrorText } from "@/lib/appKitSwapServer";
import { pickTxHash } from "@/lib/swapSettlement";

/**
 * POST /api/earn/deposit — Circle Digital Wallets only. WalletConnect/
 * injected wallets deposit entirely client-side (lib/appKitEarn.ts).
 *
 * Same long-running, streamed-NDJSON shape as /api/swap/execute: App
 * Kit's server-side adapter can raise a Circle signing challenge mid-
 * deposit, which the client solves via the existing SDK PIN/biometric
 * flow (Send/P2P/Swap all use it) while this connection stays open.
 *   {"type":"challenge","challengeId":"..."}  — as soon as App Kit creates it
 *   {"type":"result", ok:true, txHash, ...}   — only once a real txHash exists
 *   {"type":"error","error":"..."}            — any failure, at any point
 */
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
  const { vaultAddress, amount, userToken, address } = body ?? {};

  if (!vaultAddress || typeof vaultAddress !== "string") {
    return jsonError("vaultAddress is required.", 400);
  }
  if (!amount || typeof amount !== "string" || Number(amount) <= 0) {
    return jsonError("amount must be a positive amount string.", 400);
  }
  if (!address || typeof address !== "string") {
    return jsonError("address is required.", 400);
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

  let abandoned = false;
  (async () => {
    try {
      // Once a challenge has been sent the user may be mid-PIN/approval — from then on nothing is retried server-side.
      let challengeSent = false;
      abandoned = false;
      const adapter = await buildCircleUserWalletAdapter({
        userToken,
        knownArcUsdcDecimals: true, // Arc USDC's decimals() is a constant 6 — a flaky RPC read of it must not fail the request
        onChallenge: ({ challengeId }) => {
          if (abandoned) return; // the request already failed (e.g. timed out) — don't surface a late signing prompt
          challengeSent = true;
          send({ type: "challenge", challengeId });
        },
      });

      const result = await depositToEarnVaultForCircleWallet({ adapter, vaultAddress, amount, address, signingStarted: () => challengeSent });

      // txHash / transactionHash / hash — the same set Swap accepts.
      const txHash = pickTxHash(result);
      if (!txHash) {
        // Never report success without a real hash.
        send({ type: "error", error: "Deposit did not return a transaction hash — treating this as failed." });
      } else {
        send({
          type: "result",
          ok: true,
          txHash,
          explorerUrl: (result as any)?.explorerUrl ?? `https://testnet.arcscan.app/tx/${txHash}`,
          vaultAddress,
          amount,
        });
      }
    } catch (err) {
      abandoned = true;
      console.error("[earn/deposit] failed:", err);
      send({ type: "error", error: serverErrorText(err, "Deposit couldn't be completed.") });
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
