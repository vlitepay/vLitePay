"use client";

import { useEffect } from "react";
import { useAccount, useDisconnect } from "wagmi";
import { useVLiteStore } from "@/store/useVLiteStore";
import { getCircleSession } from "@/lib/circleSession";
import { CIRCLE_SESSION_DEAD_EVENT, refreshCircleSessionIfStaleDetailed } from "@/lib/circleTokenRefresh";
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
      // The Circle wallet is connected but its session is gone (cleared as dead by a refresh or a signing attempt): nothing can
      // sign any more, so end the sign-in properly instead of leaving a half-authenticated app that only says "Try again".
      if (!getCircleSession()) {
        signOut();
        return;
      }
      // Sign out only when the session is really gone ("dead"). A transient failure (network blip, 5xx, rate limit) keeps the
      // session and simply tries again on the next tick.
      const result = await refreshCircleSessionIfStaleDetailed();
      if (result === "dead") signOut();
    }

    tick();
    const interval = setInterval(tick, CIRCLE_REFRESH_CHECK_INTERVAL_MS);
    // Background/mobile tabs throttle timers, so a token can go stale while the tab sleeps — refresh as soon as it wakes
    // or the connection returns, instead of waiting for the next interval or the person's next action.
    const onWake = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("online", tick);
    // A refresh or signing attempt anywhere in the app declared the session dead — sign out right away.
    window.addEventListener(CIRCLE_SESSION_DEAD_EVENT, signOut);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("online", tick);
      window.removeEventListener(CIRCLE_SESSION_DEAD_EVENT, signOut);
    };
  }, [connector, disconnect, clearAuth]);

  return null;
}
