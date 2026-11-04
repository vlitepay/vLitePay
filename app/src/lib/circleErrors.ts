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
export const NETWORK_BUSY_MESSAGE = "Network busy. Try again.";
export const SESSION_EXPIRED_MESSAGE = "Session expired. Sign in again.";
export const ARC_TOKEN_READ_MESSAGE = "Couldn't read USDC on Arc right now. Try again.";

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

const REAL_NETWORK_PATTERN =
  /failed to fetch|networkerror|network request failed|load failed|fetch failed|could not reach|took too long to respond|timed out|timeout|etimedout|econnreset|econnrefused|rate limit|too many requests|http request failed|internal json-rpc error|\b(408|429|502|503|504)\b/i;

/**
 * A genuine network / RPC failure: offline, fetch failed (Safari says "Load failed"), a timeout, a rate limit, a 5xx from our
 * own API or the RPC. NOT viem's bare "An unknown RPC error occurred." — viem wraps EVERY provider rejection in that text,
 * including an auth failure, so on its own it proves nothing (see looksLikeBareRpcWrapper).
 */
export function looksLikeRealNetworkError(err: unknown): boolean {
  return collectCauseChain(err).some((e) => REAL_NETWORK_PATTERN.test(errorMessage(e)));
}

/** Circle's own explicit "this token is no good" signals — never viem's generic wrapper text. */
/**
 * Circle's "Provided device ID is not found in the system" family. Right after a refresh it is NOT a transient blip: the device
 * registration this session was created with is gone, which only a fresh sign-in repairs. Kept separate from hasHardAuthMarker so a
 * FIRST occurrence still gets the silent refresh + retry, while one that survives it ends the session (see circleConnector.ts).
 */
export function hasDeviceIdMarker(err: unknown): boolean {
  return collectCauseChain(err).some((e) => /device ?id/i.test(errorMessage(e)));
}

export function hasHardAuthMarker(err: unknown): boolean {
  return collectCauseChain(err).some((e) => /155104|unauthorized|invalid token|invalid grant|token expired|session expired/i.test(errorMessage(e)));
}

/**
 * Circle's explicit "this userToken is no good" signals from the UCW adapter / API — code 1098 (the adapter's INPUT-fatal for an
 * invalid or expired userToken) or wording that names the user token as invalid/expired. Auth, not network: Swap/Earn map it to
 * "Session expired. Sign in again." and never to "Network busy".
 */
export function hasDeadTokenMarker(err: unknown): boolean {
  return collectCauseChain(err).some((e) =>
    /\b1098\b|invalid (or expired )?user ?token|(user ?token|session token).{0,30}(invalid|expired)|(invalid|expired).{0,20}user ?token/i.test(errorMessage(e))
  );
}

/**
 * The kit's RPC_ENDPOINT_ERROR (it reports code 4001 for this, which is ALSO the EIP-1193 "user rejected" code — so this is
 * checked by name/text, never by the numeric code alone).
 */
export function looksLikeRpcEndpointError(err: unknown): boolean {
  return collectCauseChain(err).some((e) => /rpc[_ ]endpoint[_ ]error|rpc endpoint/i.test(errorMessage(e)) || (e as { name?: unknown } | null)?.name === "RPC_ENDPOINT_ERROR");
}

/** The kit's INPUT_UNSUPPORTED_TOKEN (1006) — in practice "Failed to read decimals() from 0x…", i.e. a failed token read, not a bad token. */
export function looksLikeUnsupportedTokenRead(err: unknown): boolean {
  return collectCauseChain(err).some((e) => /input_unsupported_token|\b1006\b|failed to read decimals\(\)/i.test(errorMessage(e)));
}

/** True when the connector (or a pre-sign refresh) already concluded the Circle session is dead. */
export function isDeadCircleSession(err: unknown): boolean {
  return collectCauseChain(err).some((e) => e instanceof CircleSessionExpiredError);
}

/**
 * True for a failure that happened while STARTING a request (before any signing prompt) and is worth one silent refresh + one
 * retry: a real network/5xx failure or an explicit stale-token signal. Never viem's bare "unknown RPC error" wrapper.
 */
export function isRetryableBeforeSigning(err: unknown): boolean {
  return (
    !isUserRejection(err) &&
    !isDeadCircleSession(err) &&
    (looksLikeRealNetworkError(err) || hasHardAuthMarker(err) || hasDeadTokenMarker(err) || hasDeviceIdMarker(err))
  );
}

/** True when the only thing in the chain is viem's generic "unknown RPC error" wrapper (no specific cause to read). */
export function looksLikeBareRpcWrapper(err: unknown): boolean {
  return collectCauseChain(err).some((e) => /unknown rpc error/i.test(errorMessage(e)));
}

/**
 * Same as describeCircleWriteError, but never calls a stale-looking token/device error "session expired", and never lets
 * viem's generic "unknown RPC error" wrapper hide the real cause. In order:
 *  1. the person cancelled → "Transaction cancelled."
 *  2. CircleSessionExpiredError (lib/circleConnector.ts throws it only when Circle rejected the session refresh, or a retry
 *     with a freshly refreshed token was still refused as unauthorized — i.e. auth is really dead) → "Session expired. Sign in again."
 *  3. a real network/RPC failure (offline, timeout, rate limit, 5xx) → "Network busy. Try again."
 *  4. a stale-looking auth/deviceId error that the connector didn't call dead → "Couldn't complete. Try again."
 *  5. nothing but viem's generic wrapper → "Network busy. Try again."
 *  6. anything else keeps its own readable message.
 * Nothing here signs the person out. Used by Send, Admin, Username/Merchant and Top Up. Swap/Earn keep
 * describeCircleWriteError exactly as before.
 */
export function describeWalletWriteError(err: unknown, fallback: string): string {
  if (isUserRejection(err)) return CANCELLED_MESSAGE;
  if (isDeadCircleSession(err)) {
    return SESSION_EXPIRED_MESSAGE;
  }
  if (looksLikeRealNetworkError(err)) return NETWORK_BUSY_MESSAGE;
  if (hasHardAuthMarker(err) || /device ?id/i.test(collectCauseChain(err).map(errorMessage).join(" | "))) {
    return "Couldn't complete. Try again.";
  }
  if (looksLikeBareRpcWrapper(err)) return NETWORK_BUSY_MESSAGE;
  return readableErrorMessage(err) || fallback;
}
