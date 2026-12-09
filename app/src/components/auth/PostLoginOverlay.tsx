"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Check, Loader2, ShieldCheck } from "lucide-react";
import clsx from "clsx";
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

function StepRow({ label, done, active }: { label: string; done: boolean; active: boolean }) {
  return (
    <li className="flex items-center gap-3 text-sm">
      <span
        className={clsx(
          "h-6 w-6 rounded-full flex items-center justify-center shrink-0 transition-colors duration-300",
          done ? "bg-success/20 text-success" : active ? "bg-vlite-cyan/15 text-vlite-cyan" : "bg-black/5 dark:bg-white/10 text-ink-muted"
        )}
        aria-hidden
      >
        {done ? <Check size={14} strokeWidth={3} /> : active ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />}
      </span>
      <span className={clsx("transition-colors duration-300", done || active ? "text-ink-light dark:text-ink-dark font-medium" : "text-ink-muted")}>{label}</span>
    </li>
  );
}

/**
 * Full-screen overlay shown once per browser session right after a Circle
 * email or Google login (never WalletConnect — AuthGate decides; a page refresh never repeats it). Home stays
 * behind it until the user taps Continue; the button unlocks once the
 * minimum time has passed and the wallet session is ready (or MAX_WAIT_MS,
 * as a backstop). Continue calls onDone, which is what lets the Home tour start.
 */
export function PostLoginOverlay({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const reduce = useReducedMotion();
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
  const progress = canContinue ? 100 : minElapsed ? 78 : 34;
  const rise = (delay: number) => ({
    initial: reduce ? false : { opacity: 0, y: 14 },
    animate: { opacity: 1, y: 0 },
    transition: { delay, duration: 0.5, ease: [0.16, 1, 0.3, 1] as const },
  });

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[100] overflow-hidden flex flex-col items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] bg-surface-light dark:bg-surface-dark"
    >
      {/* Ambient background: two slow-drifting colour orbs, static when motion is reduced. */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -top-32 -left-24 h-80 w-80 rounded-full bg-vlite-cyan/25 dark:bg-vlite-cyan/20 blur-3xl"
        animate={reduce ? undefined : { x: [0, 40, 0], y: [0, 30, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 -right-24 h-96 w-96 rounded-full bg-vlite-purple/25 dark:bg-vlite-purple/25 blur-3xl"
        animate={reduce ? undefined : { x: [0, -40, 0], y: [0, -30, 0] }}
        transition={{ duration: 16, repeat: Infinity, ease: "easeInOut" }}
      />

      <div className="relative w-full max-w-sm flex flex-col items-center text-center">
        {/* Logo with a slowly turning gradient ring; a check badge lands when the wallet is ready. */}
        <motion.div {...rise(0)} className="relative h-[112px] w-[112px] flex items-center justify-center">
          <motion.span
            aria-hidden
            className="absolute inset-0 rounded-full"
            style={{
              background: "conic-gradient(from 0deg, #22D3EE, #6366F1, #7C3AED, rgba(124,58,237,0) 62%, #22D3EE)",
              WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))",
              mask: "radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 3px))",
            }}
            animate={reduce || canContinue ? { rotate: 0 } : { rotate: 360 }}
            transition={reduce || canContinue ? { duration: 0.4 } : { duration: 3.2, repeat: Infinity, ease: "linear" }}
          />
          <BrandMark size={84} withHalo />
          <motion.span
            aria-hidden
            initial={false}
            animate={{ scale: canContinue ? 1 : 0, opacity: canContinue ? 1 : 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 18 }}
            className="absolute bottom-1 right-1 h-7 w-7 rounded-full bg-success text-white flex items-center justify-center shadow-lg ring-2 ring-surface-light dark:ring-surface-dark"
          >
            <Check size={16} strokeWidth={3} />
          </motion.span>
        </motion.div>

        <motion.h1 {...rise(0.08)} className="mt-6 text-2xl font-bold tracking-[-0.02em] text-balance">
          {canContinue ? "You're all set" : "Setting things up"}
        </motion.h1>
        <motion.p {...rise(0.14)} className="mt-1.5 text-sm text-ink-muted">
          Your wallet is getting ready.
        </motion.p>

        {/* Progress + steps */}
        <motion.div {...rise(0.2)} className="mt-6 w-full glass-panel p-4 text-left space-y-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
            <motion.div
              className="h-full rounded-full bg-vlite-gradient"
              initial={false}
              animate={{ width: `${progress}%` }}
              transition={{ duration: reduce ? 0 : 0.7, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
          <ul className="space-y-2.5">
            <StepRow label="Securing your session" done={minElapsed} active={!minElapsed} />
            <StepRow label="Preparing your wallet" done={canContinue} active={minElapsed && !canContinue} />
          </ul>
        </motion.div>

        {/* Security tip */}
        <motion.div {...rise(0.26)} className="mt-3 w-full glass-panel p-4 flex items-start gap-3 text-left">
          <span className="h-9 w-9 rounded-xl bg-vlite-purple/12 dark:bg-vlite-cyan/12 text-vlite-purple dark:text-vlite-cyan flex items-center justify-center shrink-0" aria-hidden>
            <ShieldCheck size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Protect your account</p>
            <p className="select-text mt-0.5 text-xs leading-relaxed text-ink-muted text-pretty">
              We recommend turning on 2FA for your email. Your funds stay in your wallet, but access depends on this login.
            </p>
          </div>
        </motion.div>

        <motion.div {...rise(0.32)} className="mt-5 w-full">
          <button onClick={onDone} disabled={!canContinue} className="btn-vlite-primary w-full min-h-[52px] text-base">
            {canContinue ? "Continue" : "Setting up…"}
          </button>
          <p className="mt-3 text-xs text-ink-muted max-w-[280px] mx-auto text-pretty">
            By continuing, you agree to the vLitePay{" "}
            <a href="/terms" target="_blank" rel="noreferrer" className="underline font-medium text-ink-light dark:text-ink-dark">
              Terms
            </a>{" "}
            and{" "}
            <a href="/privacy" target="_blank" rel="noreferrer" className="underline font-medium text-ink-light dark:text-ink-dark">
              Privacy Policy
            </a>
            .
          </p>
        </motion.div>
      </div>
    </div>
  );
}
