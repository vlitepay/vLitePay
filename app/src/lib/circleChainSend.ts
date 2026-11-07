"use client";

import { encodeFunctionData } from "viem";
import { runCircleSdkChallenge } from "./circleConnector";
import { getCircleSession } from "./circleSession";
import { refreshCircleSessionDetailed, refreshCircleSessionIfStaleDetailed } from "./circleTokenRefresh";
import { CircleSessionExpiredError, hasDeadTokenMarker, hasDeviceIdMarker, hasHardAuthMarker } from "./circleErrors";

const transferAbi = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

const POLL_MS = 2000;
const POLL_TIMEOUT_MS = 90_000;
const SUCCESS = new Set(["COMPLETE", "CONFIRMED"]);
const FAILURE = new Set(["FAILED", "CANCELLED", "DENIED"]);

async function findLatestTransactionId(userToken: string, walletId: string, submittedAt: number): Promise<string | null> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const res = await fetch("/api/circle/transactions", { headers: { "x-user-token": userToken } }).catch(() => null);
    if (res?.ok) {
      const body = await res.json().catch(() => null);
      const match = (body?.transactions ?? []).find((t: any) => {
        const created = t.createDate ? new Date(t.createDate).getTime() : 0;
        return (!t.walletId || t.walletId === walletId) && created >= submittedAt - 5_000;
      });
      if (match?.id) return match.id;
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  return null;
}

async function pollTxHash(transactionId: string, userToken: string): Promise<`0x${string}`> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const res = await fetch(`/api/circle/transactions/${transactionId}`, { headers: { "x-user-token": userToken } }).catch(() => null);
    if (res?.ok) {
      const body = await res.json().catch(() => null);
      const state: string | undefined = body?.state;
      if (state && FAILURE.has(state)) throw new Error(body?.errorReason || `Circle transaction ${state.toLowerCase()}`);
      if (state && SUCCESS.has(state) && body?.txHash) return body.txHash as `0x${string}`;
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  throw new Error("Timed out waiting for the transaction to confirm.");
}

/**
 * One USDC transfer from the user's Circle wallet ON A SPECIFIC CHAIN (`walletId` is that chain's wallet — Circle
 * wallets are chain-bound), via the existing /api/circle/challenge route and the SDK's confirmation step, then waits for
 * the real tx hash. Standalone copy of the confirm-and-poll steps the Arc connector uses — that connector and Arc Send are
 * not touched. Throws with Circle's own reason on failure (e.g. INSUFFICIENT_NATIVE_TOKEN when there is no gas).
 */
export async function sendUsdcFromChainWallet(args: {
  walletId: string;
  usdc: `0x${string}`;
  to: `0x${string}`;
  amountUnits: bigint;
}): Promise<`0x${string}`> {
  const data = encodeFunctionData({ abi: transferAbi, functionName: "transfer", args: [args.to, args.amountUnits] });
  return sendCallFromChainWallet({ walletId: args.walletId, to: args.usdc, data });
}

/**
 * Any contract call (approve, depositForBurn, …) from the user's Circle wallet on a specific chain, through the same challenge route,
 * PIN step and receipt polling as sendUsdcFromChainWallet above — and therefore under the same Circle Gas Station policy, so gas is
 * sponsored exactly where a plain USDC transfer from that wallet is. Used by the inbound CCTP bridge (hooks/useBringToArc.ts).
 */
export async function sendCallFromChainWallet(args: {
  walletId: string;
  to: `0x${string}`;
  data: `0x${string}`;
}): Promise<`0x${string}`> {
  return sendCallOnce(args, false);
}

/** Circle refusing the session itself (not a network/RPC/revert problem): 155104, unauthorized, invalid token, "device ID not found". */
function looksLikeRefusedSession(err: unknown): boolean {
  return hasHardAuthMarker(err) || hasDeadTokenMarker(err) || hasDeviceIdMarker(err);
}

async function sendCallOnce(
  args: { walletId: string; to: `0x${string}`; data: `0x${string}` },
  retried: boolean
): Promise<`0x${string}`> {
  // A dead session ends here with "Session expired. Sign in again."; a transient refresh failure just carries on with current tokens.
  if ((await refreshCircleSessionIfStaleDetailed()) === "dead") throw new CircleSessionExpiredError();
  const session = getCircleSession();
  if (!session) throw new CircleSessionExpiredError();

  const data = args.data;
  const submittedAt = Date.now();

  // Challenge creation + the SDK confirmation step. Nothing is signed or sent until the person confirms, so if Circle refuses the
  // SESSION here it is safe to refresh once and try again; if it still refuses after a good refresh, a "Try again" would loop forever —
  // say "Session expired. Sign in again." (the stored session is left alone; only a dead refresh clears it).
  let result: any;
  try {
    const res = await fetch("/api/circle/challenge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "eth_sendTransaction",
        params: [{ to: args.to, data, value: "0x0" }],
        userToken: session.userToken,
        walletId: args.walletId,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body?.challengeId) {
      const base = body?.message || body?.error || "Could not start the transfer.";
      throw new Error(body?.code === 155104 ? `${base} (155104)` : base);
    }
    result = await runCircleSdkChallenge(body.challengeId);
  } catch (err) {
    if (!looksLikeRefusedSession(err)) throw err;
    if (retried) {
      console.warn("[circle-session] transfer refused after a successful refresh:", String((err as Error)?.message).slice(0, 200));
      throw new CircleSessionExpiredError();
    }
    const refreshed = await refreshCircleSessionDetailed();
    if (refreshed === "dead") throw new CircleSessionExpiredError();
    if (refreshed === "transient") throw new Error("Network request failed — couldn't refresh your session");
    return sendCallOnce(args, true);
  }

  const direct = result?.data?.id ?? result?.id ?? result?.data?.transactionId ?? result?.transactionId;
  const transactionId = direct ?? (await findLatestTransactionId(session.userToken, args.walletId, submittedAt));
  if (!transactionId) throw new Error("Could not determine which transaction to track.");

  return pollTxHash(transactionId, session.userToken);
}
