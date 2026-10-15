"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";

/**
 * True while the post-login "Loading…" + 2FA overlay is up. Read by the
 * Home welcome tour so it waits for the overlay to finish instead of
 * starting underneath it. Defaults to false outside AuthGate.
 */
export const PostLoginOverlayContext = createContext(false);
export function usePostLoginOverlayActive() {
  return useContext(PostLoginOverlayContext);
}

/** If "ready" is somehow never reported, Continue unlocks after this anyway so the user is never stuck behind the overlay. */
const MAX_WAIT_MS = 8000;
export const POST_LOGIN_MIN_MS = 1200;

/**
 * Full-screen overlay shown once per browser session right after a Circle
 * email or Google login (never WalletConnect — AuthGate decides). Home stays
 * behind it until the user taps Continue; the button unlocks once the
 * minimum time has passed and the wallet session is ready (or MAX_WAIT_MS,
 * as a backstop). Continue calls onDone, which is what lets the Home tour start.
 */
export function PostLoginOverlay({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const [minElapsed, setMinElapsed] = useState(false);
  const [waitedTooLong, setWaitedTooLong] = useState(false);

  useEffect(() => {
    const min = setTimeout(() => setMinElapsed(true), POST_LOGIN_MIN_MS);
    const cap = setTimeout(() => setWaitedTooLong(true), MAX_WAIT_MS);
    return () => {
      clearTimeout(min);
      clearTimeout(cap);
    };
  }, []);

  const canContinue = minElapsed && (ready || waitedTooLong);

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 px-8 text-center bg-surface-light dark:bg-surface-dark"
    >
      <BrandMark size={64} withHalo />
      <p className="select-text text-sm font-semibold text-vlite-purple dark:text-vlite-cyan">Loading…</p>
      <p className="select-text text-sm text-vlite-purple dark:text-vlite-cyan max-w-[300px]">
        We recommend turning on 2FA for your email. Your funds stay in your wallet, but access depends on this login.
      </p>
      <button onClick={onDone} disabled={!canContinue} className="btn-vlite-primary w-full max-w-[280px] mt-3">
        Continue
      </button>
      <p className="text-xs text-vlite-purple dark:text-vlite-cyan max-w-[280px]">
        By continuing, you agree to the vLitePay{" "}
        <a href="/terms" target="_blank" rel="noreferrer" className="underline font-medium">
          Terms
        </a>{" "}
        and{" "}
        <a href="/privacy" target="_blank" rel="noreferrer" className="underline font-medium">
          Privacy Policy
        </a>
        .
      </p>
    </div>
  );
}
