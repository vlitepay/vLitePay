"use client";

import { getCircleSession, replaceCircleSessionTokens, setCircleSession, syncCircleSessionFromStorage } from "./circleSession";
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
  // Another tab may already have refreshed (see syncCircleSessionFromStorage) — judge staleness by the newest stored session.
  const session = syncCircleSessionFromStorage();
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
 *  - "dead":      the refresh itself came back 401/403 (or an explicit invalid/expired-token rejection) in the JSON shape our route
 *                 returns — see isCircleRefreshRejection — or there is no session. The session has been cleared; the person must
 *                 sign in again. This is the ONLY way the session is ever cleared: never after a 200, never because a later
 *                 signing attempt failed.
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

function isDeadRefreshStatus(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

/**
 * "This refresh token is dead": the refresh answered 401 or 403 — or another 4xx that explicitly says the token is invalid / expired /
 * revoked — AND the answer is the JSON our route always returns ({ error, code }), so a bare HTML 403/404 from the platform, a WAF
 * or a proxy (which says nothing about the refresh token) stays "transient". Also dead: our route's own 400 "…required" (the saved
 * session lacks what a refresh needs, so it can never be refreshed). Anything else — a 4xx without that signal, 5xx, 501, network
 * errors, an empty body — is transient and never clears the session.
 */
function isCircleRefreshRejection(status: number, body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const b = body as { error?: unknown; message?: unknown };
  if (status === 401 || status === 403) return true;
  const text = `${typeof b.error === "string" ? b.error : ""} ${typeof b.message === "string" ? b.message : ""}`;
  if (status === 400 && /required/i.test(text)) return true; // saved session can't ever be refreshed
  return /(invalid|expired|revoked).{0,30}(refresh|token)|(refresh|token).{0,30}(invalid|expired|revoked)/i.test(text);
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
  // Always send the NEWEST refresh token. A page that was frozen/backgrounded may hold one that another tab has already spent
  // (single-use, rotates on refresh); sending that would be rejected and wrongly read as a dead session.
  const session = syncCircleSessionFromStorage();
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
      const dead = isDeadRefreshStatus(res.status) && isCircleRefreshRejection(res.status, errorBody);
      // Every rejection, dead or transient, with the exact status + Circle's code/message (never a token) so a phone session that
      // drops can be read straight from its console.
      const eb = (errorBody ?? {}) as { code?: unknown; error?: unknown; message?: unknown };
      console.warn(
        "[circle] session refresh rejected",
        `status=${res.status}`,
        `code=${eb.code ?? ""}`,
        `error=${typeof eb.error === "string" ? eb.error : typeof eb.message === "string" ? eb.message : ""}`,
        dead ? "-> dead (signing out)" : "-> transient (session kept)"
      );
      if (dead) {
        // If another tab/flow already saved a newer token while this was in flight, the session is fine — including a tab
        // that refreshed and stored its result in localStorage (read through to storage, not just this page's memory).
        const current = syncCircleSessionFromStorage();
        if (current && current.refreshToken !== session.refreshToken) return "ok";
        announceDead();
        return "dead";
      }
      return "transient";
    }

    // HTTP 200: the refresh WORKED, and Circle has rotated the refresh token. Store the new tokens first, before anything else, and
    // report "ok" — nothing after a 200 can clear the session or send the person back to sign-in. (A body missing a field is not a
    // success, so it stays "transient" with the old tokens untouched.)
    const { userToken, encryptionKey, refreshToken } = await res.json();
    if (!userToken || !encryptionKey || !refreshToken) {
      return "transient";
    }
    replaceCircleSessionTokens({ userToken, encryptionKey, refreshToken });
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

/**
 * How old a stored session may be when the app wakes (tab visible again, page restored from the back/forward cache, window
 * focused) before it is refreshed right away. Shorter than CIRCLE_TOKEN_STALE_MS on purpose: mobile browsers suspend timers while
 * the app is backgrounded, so the periodic check can't be relied on there, and a wake is the one moment we can still act before the
 * person's next tap hits a dead token.
 */
export const CIRCLE_WAKE_REFRESH_AGE_MS = 30 * 60 * 1000;

/**
 * Return-from-background: how long ago the last successful refresh (or login) may be before a wake event refreshes again. Deliberately
 * SHORT (10 minutes) — a phone that was backgrounded for any real stretch had its timers frozen, so every wake past this age
 * refreshes immediately instead of waiting for a clock that never ran. The floor only stops a quick tab flick (focus +
 * visibilitychange + pageshow firing together, or switching away and straight back) from rotating the single-use refresh token for
 * nothing.
 */
export const CIRCLE_RETURN_REFRESH_MIN_AGE_MS = 10 * 60 * 1000;

/** While the page is visible, refresh on this cadence (guarded by the same minimum age, so a refresh that just happened isn't repeated). */
export const CIRCLE_VISIBLE_REFRESH_INTERVAL_MS = 20 * 60 * 1000;

/**
 * Wake-up variant of refreshCircleSessionIfStaleDetailed: refreshes when the stored session is older than `maxAgeMs` (or can't be
 * aged / refreshed at all). Goes through the same single in-flight refresh as every other caller, so a burst of wake events
 * (visibilitychange + pageshow + focus fire together) spends the single-use refresh token only once. Same result contract:
 * only "dead" ever clears the session.
 */
export async function refreshCircleSessionIfOlderThanDetailed(maxAgeMs: number): Promise<CircleRefreshResult> {
  const session = syncCircleSessionFromStorage();
  if (!session) return "dead";
  if (session.issuedAt && session.refreshToken && Date.now() - session.issuedAt <= maxAgeMs) return "ok";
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
