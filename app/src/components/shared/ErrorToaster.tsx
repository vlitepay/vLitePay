"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAccount, useDisconnect } from "wagmi";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, X } from "lucide-react";
import { useToastStore } from "@/store/useToastStore";
import { useVLiteStore } from "@/store/useVLiteStore";

const AUTO_DISMISS_MS = 6000;

/**
 * App-wide error banner: slides down from the top (above sheets and the header), dismissible, same glass surface and type as the
 * rest of the app in light and dark. A dead-session message ("Session expired. Sign in again.") stays until dismissed and carries a
 * Sign in button — the same sign-out the Swap/Earn sheets' old inline link used (disconnect + clear the stored Circle auth), then
 * on to the sign-in screen. Everything else auto-hides after a few seconds.
 */
export function ErrorToaster() {
  const toast = useToastStore((s) => s.toast);
  const dismiss = useToastStore((s) => s.dismiss);
  const router = useRouter();
  const { isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const authMethod = useVLiteStore((s) => s.authMethod);
  const clearAuth = useVLiteStore((s) => s.clearAuth);

  const sessionExpired = !!toast && toast.message.startsWith("Session expired");

  useEffect(() => {
    if (!toast || sessionExpired) return;
    const t = setTimeout(dismiss, AUTO_DISMISS_MS);
    return () => clearTimeout(t);
  }, [toast, sessionExpired, dismiss]);

  function handleSignIn() {
    if (isConnected) disconnect();
    if (authMethod === "circle-email") clearAuth();
    dismiss();
    router.push("/");
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[120] px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="alert"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            transition={{ duration: 0.18 }}
            className="pointer-events-auto mx-auto flex max-w-md md:max-w-xl items-center gap-3 rounded-2xl border border-black/[0.06] dark:border-white/10 bg-surface-light-raised/95 dark:bg-surface-dark-raised/95 backdrop-blur-xl px-4 py-3 text-ink-light dark:text-ink-dark shadow-xl"
          >
            <AlertCircle size={20} className="shrink-0 text-danger" aria-hidden />
            <p className="flex-1 text-sm font-medium leading-snug">{toast.message}</p>
            {sessionExpired && (
              <button onClick={handleSignIn} className="btn-vlite-primary !py-1.5 !px-3 text-xs shrink-0">
                Sign in
              </button>
            )}
            <button onClick={dismiss} aria-label="Dismiss" className="shrink-0 text-ink-muted hover:text-ink-light dark:hover:text-ink-dark">
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
