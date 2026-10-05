"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * True while the post-login "Loading…" + 2FA overlay is up. Read by the
 * Home welcome tour so it waits for the overlay to finish instead of
 * starting underneath it. Defaults to false outside AuthGate.
 */
export const PostLoginOverlayContext = createContext(false);
export function usePostLoginOverlayActive() {
  return useContext(PostLoginOverlayContext);
}

/** Never leave the user stuck behind the overlay if "ready" is somehow never reported. */
const MAX_VISIBLE_MS = 8000;
export const POST_LOGIN_MIN_MS = 1200;

/**
 * Full-screen overlay shown once per browser session right after a Circle
 * email or Google login (never WalletConnect — AuthGate decides). Stays up
 * for at least POST_LOGIN_MIN_MS, and until the wallet session is ready,
 * then calls onDone so Home is revealed. No button.
 */
export function PostLoginOverlay({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [minElapsed, setMinElapsed] = useState(false);

  useEffect(() => {
    const min = setTimeout(() => setMinElapsed(true), POST_LOGIN_MIN_MS);
    const cap = setTimeout(onDone, MAX_VISIBLE_MS);
    return () => {
      clearTimeout(min);
      clearTimeout(cap);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (minElapsed && ready) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [minElapsed, ready]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 px-8 text-center bg-surface-light dark:bg-surface-dark"
    >
      <Loader2 size={28} className="animate-spin text-vlite-purple dark:text-vlite-cyan" />
      <p className="select-text text-sm font-semibold text-vlite-purple dark:text-vlite-cyan">Loading…</p>
      <p className="select-text text-xs text-vlite-purple dark:text-vlite-cyan max-w-[240px]">
        We recommend turning on 2FA for your email to keep your account secure.
      </p>
    </div>
  );
}
