"use client";

import { getCircleSession, setCircleSession } from "./circleSession";
import { CircleSessionExpiredError } from "./circleErrors";

/**
 * Circle userTokens go stale well before "log out and back in" should be
 * the only fix. Refresh proactively — both on a periodic timer while the
 * app is open (see components/auth/CircleSessionGuard.tsx) and right
 * before a signing/transaction challenge (see lib/circleConnector.ts) —
 * rather than waiting for a challenge to fail with Circle's expired-token
 * error (155104).
 *
 * 45 minutes: Circle's userToken lives ~60 minutes, so refreshing once it is 45 minutes old (the guard checks every 5) keeps a
 * comfortable margin without refreshing — and spending a single-use refresh token — every quarter hour. Refreshing is also
 * triggered right before any signing challenge and whenever the tab wakes or comes back online, so a long-idle session is still
 * refreshed on the person's next action.
 */
const CIRCLE_TOKEN_STALE_MS = 45 * 60 * 1000;

export function isCircleSessionStale(): boolean {
  const session = getCircleSession();
  if (!session) return false;
  // A session missing either of these can't be refreshed at all (both are
  // required by /api/circle/token/refresh) — treat it as stale immediately
  // rather than only on the 15-minute clock, so refreshCircleSessionIfStale()
  // forces a refresh (and, if that fails, a clean sign-out) right away
  // instead of silently limping along until a write actually fails.
  if (!session.issuedAt || !session.refreshToken) return true;
  return Date.now() - session.issuedAt > CIRCLE_TOKEN_STALE_MS;
}

/**
 * Outcome of a refresh attempt:
 *  - "ok":        a fresh userToken/encryptionKey/refreshToken triple was saved.
 *  - "dead":      Circle itself rejected the refresh (a 4xx other than 408/429, in the JSON shape our route returns for a Circle
 *                 error — see isCircleRefreshRejection — so the refresh token is expired, revoked or missing), or there is no
 *                 session. The session has been cleared; the person must sign in again.
 *  - "transient": a network error, timeout, rate limit, 5xx, missing server key or an unexpected response. Nothing says
 *                 the session is dead, so it is left exactly as it was and the next attempt can still succeed.
 */
export type CircleRefreshResult = "ok" | "dead" | "transient";

const REFRESH_RETRY_DELAY_MS = 800;

/** Fired (on window) whenever the Circle session is cleared because it is dead — CircleSessionGuard signs the person out on it. */
export const CIRCLE_SESSION_DEAD_EVENT = "vlite:circle-session-dead";

function announceDead() {
  setCircleSession(null);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CIRCLE_SESSION_DEAD_EVENT));
}

/**
 * For a session PROVEN unusable even though a refresh succeeded: a retry with the freshly refreshed token was still refused as
 * unauthorized / invalid-token / unknown device id. Clears the session, tells the guard to sign the person out, and returns the
 * error to throw ("Session expired. Sign in again."). Used only after the one silent refresh + retry has already failed that way —
 * never for network or 5xx problems — so a soft "Try again" can't loop forever on a corpse session.
 */
export function declareCircleSessionDead(): CircleSessionExpiredError {
  announceDead();
  return new CircleSessionExpiredError();
}

function isDeadRefreshStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/**
 * A 4xx only means "this refresh token is dead" when it really came from Circle (or from our route's own validation) — our route
 * always answers in JSON: { error, code } with Circle's numeric `code` for a Circle rejection, or a 400 "…required" when the saved
 * session lacks what a refresh needs. A 4xx that is NOT that shape (an HTML 403/404 from the platform, a WAF, a proxy) says nothing
 * about the refresh token, so it stays "transient" and the session is kept.
 */
function isCircleRefreshRejection(status: number, body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as { code?: unknown; error?: unknown };
  if (typeof b.code === "number") return true; // Circle's own error code, passed through by the route
  if (status === 401) return true; // unauthorized for this refresh
  return status === 400 && typeof b.error === "string" && /required/i.test(b.error); // saved session can't ever be refreshed
}

// Refresh tokens are single-use, so two refreshes at once (the guard's timer + a signing challenge) would have the second
// one rejected for using an already-spent token and wrongly look "dead". Concurrent callers share one in-flight attempt.
let inFlightRefresh: Promise<CircleRefreshResult> | null = null;

/**
 * Unconditionally refreshes the current Circle session via
 * POST /api/circle/token/refresh, using the persisted refreshToken +
 * deviceId (see lib/circleSession.ts). On success, persists the NEW
 * userToken/encryptionKey/refreshToken triple and re-authenticates the
 * Circle SDK with the new pair (both handled by setCircleSession).
 *
 * Only a genuinely dead refresh token ("dead") clears the session. A transient
 * failure leaves it untouched and returns "transient" so callers can retry later
 * instead of signing the person out over a network blip.
 */
export function refreshCircleSessionDetailed(): Promise<CircleRefreshResult> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = refreshWithOneQuietRetry().finally(() => {
    inFlightRefresh = null;
  });
  return inFlightRefresh;
}

// A cold serverless start, a dropped mobile connection or a brief 5xx/429 shouldn't cost the person a failed action:
// one more attempt shortly after, before reporting "transient". A "dead" verdict is never retried.
async function refreshWithOneQuietRetry(): Promise<CircleRefreshResult> {
  const first = await doRefresh();
  if (first !== "transient") return first;
  await new Promise((resolve) => setTimeout(resolve, REFRESH_RETRY_DELAY_MS));
  return doRefresh();
}

async function doRefresh(): Promise<CircleRefreshResult> {
  const session = getCircleSession();
  if (!session) return "dead";

  try {
    const res = await fetch("/api/circle/token/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userToken: session.userToken,
        refreshToken: session.refreshToken,
        deviceId: session.deviceId,
      }),
    });

    if (!res.ok) {
      const errorBody = await res.json().catch(() => null);
      if (isDeadRefreshStatus(res.status) && isCircleRefreshRejection(res.status, errorBody)) {
        // If another tab/flow already saved a newer token while this was in flight, the session is fine.
        const current = getCircleSession();
        if (current && current.refreshToken !== session.refreshToken) return "ok";
        announceDead();
        return "dead";
      }
      return "transient";
    }

    const { userToken, encryptionKey, refreshToken } = await res.json();
    if (!userToken || !encryptionKey || !refreshToken) {
      return "transient";
    }

    setCircleSession({
      ...session,
      userToken,
      encryptionKey,
      refreshToken,
      issuedAt: Date.now(),
    });
    return "ok";
  } catch {
    return "transient";
  }
}

/** Boolean form: true only when the session was refreshed. A transient failure no longer clears the session. */
export async function refreshCircleSession(): Promise<boolean> {
  return (await refreshCircleSessionDetailed()) === "ok";
}

/**
 * Refreshes only if the persisted session looks stale. Shared by both the
 * app-open timer and the pre-challenge guard so neither refreshes more
 * aggressively than necessary. "ok" if the session is fine as-is or was refreshed.
 */
export async function refreshCircleSessionIfStaleDetailed(): Promise<CircleRefreshResult> {
  if (!getCircleSession()) return "dead";
  if (!isCircleSessionStale()) return "ok";
  return refreshCircleSessionDetailed();
}

/** Boolean form of the above: true if the session is fine as-is or was refreshed; false otherwise (no session, dead, or a transient failure). */
export async function refreshCircleSessionIfStale(): Promise<boolean> {
  return (await refreshCircleSessionIfStaleDetailed()) === "ok";
}

/**
 * Pre-sign step for Swap/Earn (same pattern as circleConnector's executeCircleChallenge): silently refresh a stale session
 * before the signing request is started. Throws CircleSessionExpiredError only when the session is actually dead; a transient
 * refresh failure is NOT fatal here — the request's own one-shot retry (refreshBeforeRetry) deals with it.
 */
export async function ensureFreshCircleSession(): Promise<void> {
  if ((await refreshCircleSessionIfStaleDetailed()) === "dead") {
    throw new CircleSessionExpiredError();
  }
}

/** The refresh run between a failed request start and its single retry. Dead → session expired; transient → a network error. */
export async function refreshBeforeRetry(): Promise<void> {
  const result = await refreshCircleSessionDetailed();
  if (result === "dead") throw new CircleSessionExpiredError();
  if (result === "transient") throw new Error("Network request failed — couldn't refresh your session");
}
