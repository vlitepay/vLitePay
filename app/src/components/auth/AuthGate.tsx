"use client";

import { ReactNode, useCallback, useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { useVLiteStore } from "@/store/useVLiteStore";
import { ConnectScreen } from "./ConnectScreen";
import { SplashScreen } from "@/components/SplashScreen";
import { PostLoginOverlay, PostLoginOverlayContext } from "./PostLoginOverlay";

// sessionStorage: the 2FA overlay runs once per browser session, not on every refresh.
const OVERLAY_SEEN_KEY = "vlitepay-2fa-overlay-seen";

function overlayAlreadySeen(): boolean {
  try {
    return window.sessionStorage.getItem(OVERLAY_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Gates the entire app behind a connect/login step. Authenticated means
 * either a live wagmi wallet connection, or a completed Circle email
 * session (tracked in useVLiteStore). Circle logins are now wired into
 * wagmi as a real connector (see lib/circleConnector.ts), so a live Circle
 * session shows up through `isConnected` just like any other wallet and
 * every on-chain hook in the app (useTokenBalances, useTrade, escrow, etc.)
 * works normally.
 *
 * The Circle session now persists to localStorage (see circleSession.ts)
 * and is restored synchronously as soon as the app boots — before wagmi's
 * built-in reconnect-on-mount runs — so `circleConnector.isAuthorized()`
 * reports true and wagmi reconnects the Circle wallet on page load exactly
 * the way it reconnects an injected/WalletConnect wallet. In that flow
 * `status` passes through `"reconnecting"` just like a normal wallet, and
 * `isConnected`/`address` end up populated the same way, so on-chain hooks
 * work immediately after a refresh too — not just within the original tab.
 *
 * The `authMethod === "circle-email"` fallback below now only matters for
 * the brief window before that automatic reconnect resolves, or if the
 * persisted session was cleared out from under the app (e.g. localStorage
 * wiped by the browser or user) while useVLiteStore's own record hasn't
 * caught up yet. It keeps the app shell visible in that moment rather than
 * bouncing to ConnectScreen; AuthSync reconciles the two shortly after.
 *
 * While wagmi is silently reconnecting a previously-linked wallet on page
 * load (`status === "reconnecting"`), we show the splash screen instead of
 * flashing the connect screen and then immediately swapping to the app.
 */
export function AuthGate({ children }: { children: ReactNode }) {
  const { isConnected, status, connector, address } = useAccount();
  const authMethod = useVLiteStore((s) => s.authMethod);
  const storedAddress = useVLiteStore((s) => s.address);

  const authenticated = isConnected || (authMethod === "circle-email" && !!storedAddress);
  const reconnecting = status === "reconnecting" && !authenticated;

  // Post-login overlay (Circle email / Google only). It must only follow a
  // login the user just completed on ConnectScreen — a silently restored
  // session (splash -> app) never renders ConnectScreen, so it never shows.
  // WalletConnect/injected logins also pass through ConnectScreen but are
  // excluded by the connector check below.
  const [sawConnectScreen, setSawConnectScreen] = useState(false);
  const [overlay, setOverlay] = useState<"idle" | "active" | "done">("idle");

  useEffect(() => {
    if (!authenticated && !reconnecting) setSawConnectScreen(true);
  }, [authenticated, reconnecting]);

  const isCircleLogin = connector?.id === "circle-email" || authMethod === "circle-email";

  // Decided during render (not in an effect) so the overlay is already in
  // place on the very first render that would otherwise paint Home.
  if (overlay === "idle" && sawConnectScreen && authenticated && isCircleLogin && !overlayAlreadySeen()) {
    setOverlay("active");
  }

  useEffect(() => {
    if (overlay !== "active") return;
    try {
      window.sessionStorage.setItem(OVERLAY_SEEN_KEY, "1");
    } catch {
      // sessionStorage unavailable — the overlay still runs, it just may repeat.
    }
  }, [overlay]);

  const finishOverlay = useCallback(() => setOverlay("done"), []);

  if (reconnecting) {
    return <SplashScreen />;
  }

  if (!authenticated) {
    return <ConnectScreen />;
  }

  const overlayActive = overlay === "active";

  return (
    <PostLoginOverlayContext.Provider value={overlayActive}>
      {children}
      {overlayActive && <PostLoginOverlay ready={isConnected && !!address} onDone={finishOverlay} />}
    </PostLoginOverlayContext.Provider>
  );
}
