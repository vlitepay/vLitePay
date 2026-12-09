"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useConnect } from "wagmi";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Wallet, Mail, ArrowRight, ArrowLeft, Check, ChevronDown, KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { BrandWordmark } from "@/components/BrandWordmark";
import { loginWithEmail, startGoogleLogin, completePendingGoogleLogin } from "@/lib/circle";
import { useVLiteStore } from "@/store/useVLiteStore";
import { ConnectBackdrop } from "./ConnectBackdrop";

/** lucide-react has no Google brand mark — small inline SVG, official 4-color "G". */
function GoogleIcon({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden>
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.59-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

/**
 * wagmi's raw `useConnect()` error for WalletConnect/injected connectors is
 * developer-facing (e.g. it can include a "Version: x.y.z" viem library
 * signature buried in the message) — never shown to the user verbatim.
 * Email and Google's own error states (emailError/googleError) are
 * completely separate and untouched by this.
 */
function describeConnectError(err: Error): string {
  const message = err.message.toLowerCase();
  if (message.includes("rejected") || message.includes("denied")) {
    return "Connection cancelled. Try again when you're ready.";
  }
  if (message.includes("connection request reset") || message.includes("reset")) {
    return "Connection was reset. Tap WalletConnect and try again.";
  }
  return "Couldn't connect. Try again.";
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALUE_LINES = ["Send by @username", "Trade in escrow", "Top up airtime and data", "Cash out to local currency"] as const;

/** One line under the headline that cycles through what the app does. Static for reduced motion. */
function RotatingLine() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % VALUE_LINES.length), 2800);
    return () => window.clearInterval(id);
  }, [reduce]);
  return (
    <div className="relative h-7 overflow-hidden" aria-live="off">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={i}
          initial={reduce ? false : { y: 14, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={reduce ? undefined : { y: -14, opacity: 0 }}
          transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
          className="text-base font-semibold text-vlite-purple dark:text-vlite-cyan"
        >
          {VALUE_LINES[i]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

const TRUST = [
  { label: "Non-custodial", Icon: Lock },
  { label: "No seed phrase", Icon: KeyRound },
  { label: "Escrow-protected P2P", Icon: ShieldCheck },
] as const;

export function ConnectScreen() {
  const { connectors, connect, connectAsync, isPending, error: connectError } = useConnect();
  const setAuth = useVLiteStore((s) => s.setAuth);
  const [mode, setMode] = useState<"choose" | "email">("choose");
  const [email, setEmail] = useState("");
  const [walletsOpen, setWalletsOpen] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  // True only during the brief window right after redirecting back from
  // Google, while completePendingGoogleLogin() is resolving — false and
  // near-instant on every other page load, since there's nothing pending.
  const [completingGoogle, setCompletingGoogle] = useState(false);
  // The Circle connector is driven programmatically after a successful
  // email login (below) — it isn't a "pick your wallet" option, so it's
  // excluded from the manual wallet list rendered further down. The
  // generic "injected" connector is hidden too — wagmi's multi-injected
  // provider discovery (mipd) already surfaces each actually-installed
  // wallet (MetaMask, Rabby, etc.) as its own separate connector entry, so
  // this generic fallback button was redundant with those, not a distinct
  // option. WalletConnect and every auto-detected wallet connector are
  // untouched.
  const walletConnectors = connectors.filter((c) => c.id !== "circle-email" && c.id !== "injected");

  /** Shared by both email and Google's success paths — connects the
   * session-based circle-email wagmi connector and flips the app's auth
   * state, identically regardless of which method produced the session. */
  async function finishCircleLogin(walletAddress: `0x${string}`, email?: string) {
    const circleWagmiConnector = connectors.find((c) => c.id === "circle-email");
    if (circleWagmiConnector) {
      // The real handoff: AuthGate watches wagmi's own isConnected and swaps
      // ConnectScreen for Home the instant this resolves. The post-login
      // "Loading…" + 2FA overlay now lives in AuthGate (components/auth/
      // PostLoginOverlay.tsx), so it also covers the Google redirect return.
      await connectAsync({ connector: circleWagmiConnector });
    }

    setAuth("circle-email", walletAddress);

    // Best-effort, fire-and-forget: persist the email Circle just gave us
    // onto the profile (only if one isn't already stored — see
    // lib/supabase-profile-email.ts). Never awaited by the caller and never
    // surfaced as a login error. Absent entirely for Google logins where
    // Google didn't return one.
    if (email) {
      fetch("/api/profile/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: walletAddress, email }),
      }).catch(() => {
        // Deliberately silent — see comment above.
      });
    }
  }

  // Catches a Google login completing after the full-page redirect back
  // from accounts.google.com — see lib/circle.ts's completePendingGoogleLogin
  // for why this can't just be awaited inline in handleGoogleSubmit below.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const session = await completePendingGoogleLogin().catch((err) => {
        if (!cancelled) setGoogleError(err?.message || "Google sign-in failed, please try again.");
        return null;
      });
      if (cancelled || !session) return;
      setCompletingGoogle(true);
      try {
        await finishCircleLogin(session.walletAddress, session.email);
      } catch (err: any) {
        if (!cancelled) setGoogleError(err?.message || "Something went wrong, please try again.");
      } finally {
        if (!cancelled) setCompletingGoogle(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleEmailSubmit() {
    if (!EMAIL_RE.test(email.trim())) return;
    setEmailBusy(true);
    setEmailError(null);
    try {
      const session = await loginWithEmail(email.trim());
      await finishCircleLogin(session.walletAddress, session.email);
    } catch (err: any) {
      setEmailError(
        err?.message === "Could not start Circle login session"
          ? "Email sign-in isn't configured on this environment yet. Try connecting a wallet instead."
          : err?.message || "Something went wrong, please try again."
      );
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleGoogleSubmit() {
    setGoogleBusy(true);
    setGoogleError(null);
    try {
      // Navigates the page to Google — nothing after this line runs in
      // this invocation. The result is caught by the useEffect above on
      // the next page load, after Google redirects back.
      await startGoogleLogin();
    } catch (err: any) {
      // Only reachable if startGoogleLogin() throws BEFORE the redirect
      // (e.g. Google isn't configured, or the device-token request failed)
      // — a real mid-flow failure is caught by the useEffect instead.
      setGoogleError(err?.message || "Something went wrong, please try again.");
      setGoogleBusy(false);
    }
  }

  const emailValid = EMAIL_RE.test(email.trim());
  const panelMotion = { initial: { opacity: 0, y: 10 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -6 }, transition: { duration: 0.2 } };

  return (
    <div className="relative min-h-dvh flex flex-col items-center justify-between px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
      <ConnectBackdrop />

      <main className="relative z-10 flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-7 py-6">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center gap-3 text-center"
        >
          <BrandMark size={84} withHalo />
          <h1 className="flex justify-center">
            <BrandWordmark size="text-3xl" tone="connect" />
          </h1>
          <p className="font-display text-[1.65rem] leading-[1.15] font-extrabold tracking-[-0.03em] text-balance">
            Your money. Local rails.{" "}
            <span className="bg-gradient-to-r from-vlite-cyan to-vlite-purple bg-clip-text text-transparent">One wallet.</span>
          </p>
          <RotatingLine />
        </motion.div>

        <motion.section
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Sign in"
          className="glass-panel relative w-full overflow-hidden rounded-[2rem] p-5 shadow-card dark:shadow-card-dark"
        >
          <div className="portfolio-wash absolute inset-0" aria-hidden />
          <div className="relative">
            <AnimatePresence mode="wait" initial={false}>
              {completingGoogle ? (
                <motion.div key="finishing" {...panelMotion} className="flex flex-col items-center gap-3 py-8 text-center" role="status">
                  <Loader2 size={30} className="animate-spin text-vlite-cyan" />
                  <p className="text-base font-semibold">Finishing sign-in…</p>
                  <p className="text-xs text-ink-muted">Setting up your wallet</p>
                </motion.div>
              ) : mode === "choose" ? (
                <motion.div key="choose" {...panelMotion} className="flex flex-col gap-2.5">
                  <div className="mb-1 text-center">
                    <h2 className="text-base font-semibold">Sign in or create your wallet</h2>
                    <p className="mt-0.5 text-xs text-ink-muted">Takes under a minute. No password to remember.</p>
                  </div>

                  <button onClick={() => setMode("email")} className="btn-vlite-primary w-full justify-between !py-3.5 min-h-[52px]">
                    <span className="flex items-center gap-2.5">
                      <Mail size={18} /> Continue with email
                    </span>
                    <ArrowRight size={16} />
                  </button>

                  <button
                    onClick={handleGoogleSubmit}
                    disabled={googleBusy}
                    className="btn-vlite-secondary w-full justify-between !py-3.5 min-h-[52px] disabled:opacity-50"
                  >
                    <span className="flex items-center gap-2.5">
                      <GoogleIcon size={18} /> {googleBusy ? "Redirecting to Google…" : "Continue with Google"}
                    </span>
                    <ArrowRight size={16} className="text-ink-muted" />
                  </button>
                  {googleError && <p className="text-xs text-danger">{googleError}</p>}

                  {walletConnectors.length > 0 && (
                    <>
                      <div className="my-1 flex items-center gap-3">
                        <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                        <span className="text-xs text-ink-muted">or</span>
                        <div className="h-px flex-1 bg-black/10 dark:bg-white/10" />
                      </div>

                      <button
                        type="button"
                        onClick={() => setWalletsOpen((v) => !v)}
                        aria-expanded={walletsOpen}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold text-ink-muted transition-colors hover:text-ink-light dark:hover:text-ink-dark"
                      >
                        <Wallet size={16} /> Use a crypto wallet
                        <ChevronDown size={15} className={walletsOpen ? "rotate-180 transition-transform" : "transition-transform"} />
                      </button>

                      <AnimatePresence initial={false}>
                        {walletsOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.15 }}
                            className="flex flex-col gap-2"
                          >
                            {walletConnectors.map((connector) => (
                              <button
                                key={connector.uid}
                                onClick={() => connect({ connector })}
                                disabled={isPending}
                                className="btn-vlite-secondary w-full justify-between !py-3 min-h-[48px] disabled:opacity-50"
                              >
                                <span className="flex items-center gap-2.5">
                                  <Wallet size={16} className="text-vlite-purple" /> {connector.name}
                                </span>
                                <ArrowRight size={15} className="text-ink-muted" />
                              </button>
                            ))}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </>
                  )}

                  {connectError && <p className="text-xs text-danger">{describeConnectError(connectError)}</p>}
                </motion.div>
              ) : (
                <motion.div key="email" {...panelMotion} className="flex flex-col gap-4">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMode("choose");
                        setEmailError(null);
                      }}
                      aria-label="Back"
                      className="btn-vlite-icon -ml-1 shrink-0"
                    >
                      <ArrowLeft size={18} />
                    </button>
                    <div>
                      <h2 className="text-base font-semibold leading-tight">Continue with email</h2>
                      <p className="text-xs text-ink-muted">We'll email you a one-time code. No password.</p>
                    </div>
                  </div>

                  <label className="relative block">
                    <span className="sr-only">Email address</span>
                    <Mail size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden />
                    <input
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      enterKeyHint="go"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleEmailSubmit()}
                      placeholder="you@example.com"
                      autoFocus
                      className="min-h-[52px] w-full rounded-2xl border border-black/10 bg-white/60 py-3 pl-11 pr-11 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan dark:border-white/10 dark:bg-white/5"
                    />
                    {emailValid && <Check size={18} className="absolute right-4 top-1/2 -translate-y-1/2 text-success" aria-hidden />}
                  </label>
                  {emailError && <p className="-mt-2 text-xs text-danger">{emailError}</p>}

                  <button onClick={handleEmailSubmit} disabled={emailBusy || !emailValid} className="btn-vlite-primary w-full !py-3.5 min-h-[52px]">
                    {emailBusy ? (
                      <>
                        <Loader2 size={17} className="animate-spin" /> Sending code…
                      </>
                    ) : (
                      "Continue"
                    )}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.section>

        <ul className="flex flex-wrap items-center justify-center gap-2" aria-label="Why vLitePay">
          {TRUST.map(({ label, Icon }) => (
            <li key={label} className="inline-flex items-center gap-1.5 rounded-full glass-panel-flush px-3 py-1.5 text-[11px] font-medium text-ink-muted">
              <Icon size={12} aria-hidden /> {label}
            </li>
          ))}
        </ul>
      </main>

      <footer className="relative z-10 max-w-[280px] text-center text-[11px] leading-relaxed text-ink-muted">
        By continuing, you agree to the vLitePay{" "}
        <Link href="/terms" target="_blank" rel="noreferrer" className="font-medium underline">
          Terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy" target="_blank" rel="noreferrer" className="font-medium underline">
          Privacy Policy
        </Link>
        .
      </footer>
    </div>
  );
}
