"use client";

import { useEffect } from "react";
import { useAccount, useDisconnect } from "wagmi";
import { useVLiteStore } from "@/store/useVLiteStore";
import { getCircleSession } from "@/lib/circleSession";
import {
  CIRCLE_SESSION_DEAD_EVENT,
  CIRCLE_WAKE_REFRESH_AGE_MS,
  refreshCircleSessionIfOlderThanDetailed,
  refreshCircleSessionIfStaleDetailed,
} from "@/lib/circleTokenRefresh";
import { notify } from "@/lib/notify";

/** How often to check whether the Circle session needs refreshing while the app stays open. Independent of CIRCLE_TOKEN_STALE_MS in circleTokenRefresh.ts — this just needs to be frequent enough that the staleness window is never missed by more than a few minutes. */
const CIRCLE_REFRESH_CHECK_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Mounted once at the app root (see components/Providers.tsx). For as long
 * as a Circle (email or Google) User-Controlled Wallet session is active,
 * periodically refreshes it before it goes stale — fixing the "session
 * goes stale after hours of inactivity, transaction challenges fail until
 * logout/login" issue for both login methods (they share the same
 * userToken/refreshToken mechanics, so one guard covers both).
 *
 * If a refresh attempt itself fails (e.g. the refresh token has expired or
 * was revoked), the session is torn down for real — Circle session
 * cleared (already done inside refreshCircleSessionIfStale), wagmi
 * disconnected, useVLiteStore's auth record cleared, and the user is
 * notified — rather than leaving a half-authenticated app open with no
 * explanation.
 */
export function CircleSessionGuard() {
  const { connector } = useAccount();
  const { disconnect } = useDisconnect();
  const clearAuth = useVLiteStore((s) => s.clearAuth);

  useEffect(() => {
    if (connector?.id !== "circle-email") return;

    let cancelled = false;
    let signedOut = false;

    function signOut() {
      if (cancelled || signedOut) return;
      signedOut = true;
      clearAuth();
      disconnect();
      notify({
        category: "system",
        title: "Signed out",
        message: "Your session expired for security. Please sign in again.",
      });
    }

    async function tick() {
      if (!getCircleSession()) return;
      // Sign out ONLY when the refresh itself came back dead (401/403 — the session was just cleared and announced). A refresh that
      // succeeded ("ok", i.e. HTTP 200 with the new tokens saved) or failed transiently (network blip, 5xx, rate limit) never signs
      // anyone out; a transient failure simply tries again on the next tick.
      const result = await refreshCircleSessionIfStaleDetailed();
      if (result === "dead") signOut();
    }

    tick();
    const interval = setInterval(tick, CIRCLE_REFRESH_CHECK_INTERVAL_MS);
    // Mobile browsers suspend timers while the app is backgrounded, so the interval above can't keep the token alive there.
    // When the app wakes — tab visible again, page restored from the back/forward cache, window focused — refresh immediately if
    // the stored session is older than 30 minutes (well inside the ~60 minute token life), instead of waiting for the next
    // interval or the person's next action. Same dead-only sign-out rule as tick(); a transient failure leaves the session alone.
    async function wake() {
      if (document.visibilityState !== "visible") return;
      if (!getCircleSession()) return;
      const result = await refreshCircleSessionIfOlderThanDetailed(CIRCLE_WAKE_REFRESH_AGE_MS);
      if (result === "dead") signOut();
    }
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("focus", wake);
    // Connection returned: keep the existing behaviour (refresh if past the normal staleness window).
    window.addEventListener("online", tick);
    // A refresh or signing attempt anywhere in the app declared the session dead — sign out right away.
    window.addEventListener(CIRCLE_SESSION_DEAD_EVENT, signOut);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", tick);
      window.removeEventListener(CIRCLE_SESSION_DEAD_EVENT, signOut);
    };
  }, [connector, disconnect, clearAuth]);

  return null;
}
