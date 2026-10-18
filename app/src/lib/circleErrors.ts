/**
 * Shared between lib/circleConnector.ts (decides whether to refresh +
 * retry a Circle write) and every hook that displays the result of one
 * (Send, top-up, P2P, ...). Kept dependency-free (no imports from
 * circleSession/circleTokenRefresh/circleConnector) so it can be imported
 * from either side without any circular-import risk.
 */

/**
 * Thrown by lib/circleConnector.ts once a Circle write has already been
 * retried once after a session refresh and still failed for a
 * session-related reason — or the refresh itself failed. This is the one
 * error type meant to definitively mean "sign in again": callers should
 * check for it structurally (`instanceof`) rather than re-guessing from
 * text, since by the time it's thrown, this file's own retry-once logic
 * has already ruled out a transient problem.
 */
export class CircleSessionExpiredError extends Error {
  constructor() {
    super("Session expired. Sign in again.");
    this.name = "CircleSessionExpiredError";
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const anyErr = err as Record<string, unknown>;
    if (typeof anyErr.shortMessage === "string") return anyErr.shortMessage;
    if (typeof anyErr.message === "string") return anyErr.message;
  }
  return String(err ?? "");
}

/**
 * Wagmi/viem's write actions (writeContract, sendTransaction,
 * signTypedData) commonly re-throw a wrapping BaseError with our
 * connector's real rejection attached only as `.cause` — sometimes several
 * layers deep — rather than surfacing it as the top-level thrown value.
 * Walking the chain (bounded depth, just in case something cycles) is the
 * only reliable way to find what our own connector actually rejected with.
 */
function collectCauseChain(err: unknown, depth = 0): unknown[] {
  if (err === null || err === undefined || depth > 6) return [];
  const cause = (err as any)?.cause;
  return [err, ...collectCauseChain(cause, depth + 1)];
}

/**
 * Circle's own SDK/API failures for an expired/invalid session don't
 * always carry a code we can rely on by the time they've passed through
 * wagmi/viem — 155104 sometimes survives in the message text itself,
 * other times it surfaces as "unauthorized", or as viem's own generic
 * "unknown RPC error" wrapper text once our real message has been
 * discarded. Matched case-insensitively, at any depth of `.cause`.
 */
export function looksLikeStaleCircleSessionError(err: unknown): boolean {
  return collectCauseChain(err).some((e) => {
    if (e instanceof CircleSessionExpiredError) return true;
    const message = errorMessage(e).toLowerCase();
    return (
      message.includes("155104") ||
      message.includes("unauthorized") ||
      message.includes("invalid token") ||
      message.includes("invalid grant") ||
      message.includes("token expired") ||
      message.includes("session expired") ||
      message.includes("unknown rpc error")
    );
  });
}

function looksLikeGenericRpcNoise(err: unknown): boolean {
  return collectCauseChain(err).some((e) => {
    const message = errorMessage(e).toLowerCase();
    return (
      message.includes("unknown rpc error") ||
      message.includes("internal json-rpc error") ||
      message.includes("failed to fetch") ||
      message.includes("networkerror")
    );
  });
}

/**
 * Single place Send/top-up/P2P (and anything else writing through the
 * Circle wallet) turn a caught error into UI copy. Never shows viem's raw
 * "An unknown RPC error occurred" text — that's either a stale Circle
 * session (should already have been caught and retried inside
 * circleConnector.ts; this is the backstop if it somehow still surfaces)
 * or a genuine transient network/RPC hiccup, and either way the person
 * needs to know what to do next, not viem's internal wording. Any other
 * error (a real contract revert, the user cancelling the PIN prompt, "not
 * enough balance", etc.) keeps its own specific message unchanged.
 */
export function describeCircleWriteError(err: unknown, fallback: string): string {
  if (isUserRejection(err)) {
    return CANCELLED_MESSAGE;
  }
  if (looksLikeStaleCircleSessionError(err)) {
    return "Session expired. Sign in again.";
  }
  if (looksLikeGenericRpcNoise(err)) {
    return "Network busy. Try again.";
  }
  return readableErrorMessage(err) || fallback;
}

export const CANCELLED_MESSAGE = "Transaction cancelled.";

const USER_REJECTION_PATTERN =
  /user (rejected|denied|cancel{1,2}ed|closed)|rejected the request|request (was )?rejected|denied transaction signature|action_rejected|userrejectedrequest|signing was cancel{1,2}ed|(cancel{1,2}ed|closed|dismissed) by (the )?user/i;

/**
 * True when the person declined the signature/transaction/PIN prompt (WalletConnect, injected wallets or Circle). Looks at
 * the whole `.cause` chain — wagmi/viem wrap the wallet's rejection — and at the EIP-1193 rejection code 4001. Deliberately
 * NOT a bare "cancelled" match, so a contract revert like "TradeAlreadyCancelled" isn't mistaken for the user backing out.
 */
export function isUserRejection(err: unknown): boolean {
  return collectCauseChain(err).some((e) => {
    const anyErr = e as Record<string, unknown> | null;
    if (anyErr && typeof anyErr === "object") {
      if (anyErr.code === 4001 || anyErr.code === "ACTION_REJECTED") return true;
      if (anyErr.name === "UserRejectedRequestError") return true;
    }
    return USER_REJECTION_PATTERN.test(errorMessage(e));
  });
}

/**
 * errorMessage(), minus viem's debug appendix ("Request Arguments: …", "Details: …", "Version: viem@…"). Prefers viem's
 * own one-line `shortMessage` from the first error in the chain that has one. Real errors (a revert reason, "not enough
 * balance") keep their wording — only the dump around it is dropped.
 */
export function readableErrorMessage(err: unknown): string {
  for (const e of collectCauseChain(err)) {
    const short = (e as Record<string, unknown> | null)?.shortMessage;
    if (typeof short === "string" && short.trim()) return short.trim();
  }
  const message = errorMessage(err);
  const cut = message.search(/\n\s*(Request Arguments|Raw Call Arguments|Contract Call|Details|Docs|Version):/i);
  return (cut >= 0 ? message.slice(0, cut) : message).trim();
}

/**
 * Same as describeCircleWriteError, but never calls a stale-looking token/device error "session expired": a user
 * cancelling shows "Transaction cancelled."; "Session expired. Sign in again." appears ONLY for CircleSessionExpiredError (lib/
 * circleConnector.ts throws it after it has already refreshed and retried once, or the refresh itself failed — i.e. the
 * session really is gone); any other stale-looking error (deviceId, 155104, "unauthorized", …) reads "Couldn't complete.
 * Try again." and nothing is signed out. Used by Send, Admin, Username/Merchant and Top Up. Swap/Earn keep
 * describeCircleWriteError exactly as before.
 */
export function describeWalletWriteError(err: unknown, fallback: string): string {
  if (isUserRejection(err)) return CANCELLED_MESSAGE;
  if (collectCauseChain(err).some((e) => e instanceof CircleSessionExpiredError)) {
    return "Session expired. Sign in again.";
  }
  if (looksLikeGenericRpcNoise(err)) return "Network busy. Try again.";
  if (looksLikeStaleCircleSessionError(err) || /device ?id/i.test(collectCauseChain(err).map(errorMessage).join(" | "))) {
    return "Couldn't complete. Try again.";
  }
  return readableErrorMessage(err) || fallback;
}
