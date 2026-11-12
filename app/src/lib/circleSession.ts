"use client";

import { getCircleSdk } from "./circleSdk";

/**
 * In-memory + persisted bridge between Circle's login flow (lib/circle.ts)
 * and the custom wagmi connector (lib/circleConnector.ts). Kept in its own
 * module (rather than living in either file) so neither has to import the
 * other.
 *
 * Persistence: the session is mirrored to localStorage so it survives a
 * page reload. On module load (i.e. as soon as the app boots on the
 * client), we synchronously read it back and re-hydrate both the in-memory
 * `currentSession` and the Circle SDK's own authentication state — this has
 * to happen before wagmi's automatic reconnect-on-mount runs, which is why
 * it's done at module-eval time rather than inside a React effect.
 * `circleConnector.isAuthorized()` then reports true immediately, so
 * wagmi's built-in reconnect flow logs the Circle wallet back in exactly
 * the same way it reconnects an injected/WalletConnect wallet.
 *
 * Known limitation (now fixed — see lib/circleTokenRefresh.ts): Circle's
 * userToken has its own server-side expiry. This module now also persists
 * `refreshToken`/`deviceId`/`issuedAt` alongside the token pair so a stale
 * session can be refreshed (POST /api/circle/token/refresh) instead of
 * forcing a full re-login.
 */
export interface CircleSession {
  address: `0x${string}`;
  walletId: string;
  userToken: string;
  encryptionKey: string;
  /** Circle's refresh token — required to call /api/circle/token/refresh. */
  refreshToken: string;
  /** Same deviceId used at login (sdk.getDeviceId()) — Circle's refresh endpoint requires it too. */
  deviceId: string;
  /** Date.now() when this userToken/refreshToken pair was (re)issued — drives staleness checks in circleTokenRefresh.ts. */
  issuedAt: number;
}

const STORAGE_KEY = "vlitepay-circle-session";

function isCircleSession(value: unknown): value is CircleSession {
  return (
    !!value &&
    typeof value === "object" &&
    typeof (value as any).address === "string" &&
    typeof (value as any).walletId === "string" &&
    typeof (value as any).userToken === "string" &&
    typeof (value as any).encryptionKey === "string" &&
    typeof (value as any).refreshToken === "string" &&
    typeof (value as any).deviceId === "string" &&
    typeof (value as any).issuedAt === "number"
  );
}

function readFrom(kind: "localStorage" | "sessionStorage"): CircleSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window[kind].getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isCircleSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * localStorage is the source of truth. If it is empty or blocked (some mobile/in-app browsers and private modes drop or refuse
 * it), fall back to this tab's sessionStorage mirror, which survives reloads and the OS discarding a backgrounded tab.
 */
function readPersistedSession(): CircleSession | null {
  return readFrom("localStorage") ?? readFrom("sessionStorage");
}

let persistWarned = false;

function writePersistedSession(session: CircleSession | null) {
  if (typeof window === "undefined") return;
  if (!session) {
    for (const kind of ["localStorage", "sessionStorage"] as const) {
      try {
        window[kind].removeItem(STORAGE_KEY);
      } catch {
        // Storage unavailable — nothing to remove.
      }
    }
    return;
  }
  const json = JSON.stringify(session);
  let savedLocally = false;
  try {
    window.localStorage.setItem(STORAGE_KEY, json);
    // Read it straight back: some mobile webviews accept the write and silently drop it.
    savedLocally = window.localStorage.getItem(STORAGE_KEY) === json;
  } catch {
    // localStorage unavailable (private browsing, storage full/blocked, etc.).
  }
  try {
    window.sessionStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Mirror is best-effort.
  }
  if (!savedLocally && !persistWarned) {
    persistWarned = true;
    console.warn("[circle] session could not be saved to localStorage — relying on this tab's session mirror only");
  }
  if (savedLocally) requestDurableStorage();
}

let durableRequested = false;

/** Ask the browser not to evict this origin's storage under pressure (Chrome/Android, Safari 17+). Best-effort, once. */
function requestDurableStorage() {
  if (durableRequested || typeof navigator === "undefined") return;
  durableRequested = true;
  try {
    void navigator.storage?.persist?.();
  } catch {
    // Not supported — harmless.
  }
}

// Set when ANOTHER tab removes the stored session (an explicit sign-out there). A browser wiping storage on its own fires no such
// event, which is exactly how the two cases are told apart below.
let clearedElsewhere = false;

/**
 * If this page still holds a session in memory but the stored copy has vanished (the browser evicted/cleared storage while the
 * app sat in the background), put it back so the next load — and the next tab — still finds it. Never runs after another tab
 * signed out, and never writes anything when there is no session in memory, so it can't resurrect a signed-out session.
 */
function healPersistedSession() {
  if (!currentSession || clearedElsewhere) return;
  if (readFrom("localStorage")) return;
  writePersistedSession(currentSession);
}

let currentSession: CircleSession | null = readPersistedSession();

// Re-hydrate the Circle SDK's own auth state immediately so a restored
// session can actually execute a signing challenge later, not just report
// an address.
if (currentSession) {
  try {
    getCircleSdk().setAuthentication({
      userToken: currentSession.userToken,
      encryptionKey: currentSession.encryptionKey,
    });
  } catch {
    // The session itself is restored either way; the SDK is re-authenticated from it on the next action.
  }
  // Restored from the tab mirror because localStorage was empty? Put it back in localStorage too.
  healPersistedSession();
}

/**
 * Every field a later refresh needs must be present and non-empty. A login that hands back an empty refreshToken/deviceId would
 * otherwise be saved "successfully", then fail validation or be unrefreshable (Circle's refresh needs both) — i.e. a session that
 * looks fine and logs the person out later. Better to fail the login loudly than to persist half a session.
 */
function isCompleteSession(session: CircleSession): boolean {
  const strings = [session.address, session.walletId, session.userToken, session.encryptionKey, session.refreshToken, session.deviceId];
  return strings.every((v) => typeof v === "string" && v.length > 0) && Number.isFinite(session.issuedAt) && session.issuedAt > 0;
}

export function setCircleSession(session: CircleSession | null) {
  if (session && !isCompleteSession(session)) {
    throw new Error("Circle returned an incomplete session (missing refresh token or device id) — please sign in again.");
  }
  currentSession = session;
  if (session) clearedElsewhere = false; // a fresh sign-in in this tab supersedes another tab's earlier sign-out
  writePersistedSession(session);

  if (session) {
    getCircleSdk().setAuthentication({ userToken: session.userToken, encryptionKey: session.encryptionKey });
  }
}

/**
 * The ONLY write a successful refresh (HTTP 200) makes. Circle rotates the refresh token on every refresh, so the new triple must
 * ALWAYS be stored — losing it strands the session on a spent refresh token. Unlike setCircleSession it therefore never throws for
 * the session's other (unchanged) fields, and it merges into the CURRENT session, not a copy taken before the request. Returns
 * false only if there is no session any more (the person signed out meanwhile) — a signed-out session is never resurrected.
 */
export function replaceCircleSessionTokens(tokens: { userToken: string; encryptionKey: string; refreshToken: string }): boolean {
  const base = currentSession;
  if (!base) return false;
  const next: CircleSession = {
    ...base,
    userToken: tokens.userToken,
    encryptionKey: tokens.encryptionKey,
    refreshToken: tokens.refreshToken,
    issuedAt: Date.now(),
  };
  currentSession = next;
  writePersistedSession(next);
  try {
    getCircleSdk().setAuthentication({ userToken: next.userToken, encryptionKey: next.encryptionKey });
  } catch {
    // The tokens are stored either way; the SDK is re-authenticated from them on the next load or action.
  }
  return true;
}

/**
 * Adopts the persisted session when ANOTHER tab / app instance of this same wallet has since refreshed it.
 *
 * Why this exists: `currentSession` lives in this page's memory, while localStorage is shared by every tab. Circle refresh tokens
 * are single-use and rotate on every refresh, so if a second instance refreshed while this page was backgrounded or frozen (very
 * common on phones — a second tab, a wallet/OAuth redirect coming back in a new tab, the browser restoring a suspended tab), this
 * page's copy holds an already-spent refresh token. Refreshing with it is rejected and looks exactly like a dead session, even
 * though the stored session is perfectly valid. Reading through to storage first removes that false "Session expired".
 *
 * Only ever moves FORWARD to a strictly newer session for the same wallet — it never clears, never switches account, and never
 * resurrects a session this page has signed out of.
 */
export function syncCircleSessionFromStorage(): CircleSession | null {
  const base = currentSession;
  if (!base) return null;
  const persisted = readPersistedSession();
  if (
    persisted &&
    persisted.refreshToken !== base.refreshToken &&
    persisted.issuedAt > base.issuedAt &&
    persisted.address.toLowerCase() === base.address.toLowerCase() &&
    persisted.walletId === base.walletId
  ) {
    currentSession = persisted;
    try {
      getCircleSdk().setAuthentication({ userToken: persisted.userToken, encryptionKey: persisted.encryptionKey });
    } catch {
      // Re-authenticated from the stored tokens on the next load or action.
    }
  }
  return currentSession;
}

// Another tab saved a newer session (refresh) → follow it right away, not only at the next refresh attempt.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === STORAGE_KEY) {
      clearedElsewhere = e.newValue === null;
      if (!clearedElsewhere) syncCircleSessionFromStorage();
    }
  });
  // The page is leaving the foreground (tab switch, app switch, OS about to freeze or kill it): make sure the stored copy is intact.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") healPersistedSession();
  });
  window.addEventListener("pagehide", healPersistedSession);
}

export function getCircleSession(): CircleSession | null {
  return currentSession;
}
