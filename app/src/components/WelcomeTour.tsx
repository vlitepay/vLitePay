"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePostLoginOverlayActive } from "@/components/auth/PostLoginOverlay";

// localStorage: once per browser. Written the moment the tour is shown, so a
// refresh mid-tour does not replay it either.
const TOUR_DONE_KEY = "vlitepay-welcome-tour-done";

type TourStep = { key: string; text: string };

// In order. A step is used only if its [data-tour="<key>"] control is on Home right now.
const ALL_STEPS: TourStep[] = [
  { key: "bank", text: "Bank — set up a bank account for cash-outs." },
  { key: "p2p", text: "P2P Trade — buy and sell with other people, with funds held in escrow." },
  { key: "swap", text: "Swap — move between USDC, EURC and cirBTC." },
  { key: "earn", text: "Earn — put USDC or EURC in a vault to earn yield." },
  { key: "search", text: "Search — find people by username." },
  { key: "notifications", text: "Notifications — trade and account updates show up here." },
];

const PAD = 6;

function findTarget(key: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${key}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 ? el : null;
}

function tourAlreadyDone(): boolean {
  try {
    return window.localStorage.getItem(TOUR_DONE_KEY) === "1";
  } catch {
    // Storage unavailable: don't risk nagging on every load.
    return true;
  }
}

/**
 * First-run welcome for Home (replaces the old "Get started" card): one
 * welcome card, then a walk through the Home controls that are actually
 * present — one highlighted at a time, the rest dimmed. Runs for email,
 * Google and WalletConnect users alike, but waits for the post-login 2FA
 * overlay (email/Google only) to finish first.
 */
export function WelcomeTour() {
  const overlayActive = usePostLoginOverlayActive();
  const [mounted, setMounted] = useState(false);
  const [stage, setStage] = useState<"hidden" | "welcome" | "steps">("hidden");
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [radius, setRadius] = useState("16px");

  useEffect(() => setMounted(true), []);

  // Start once Home has settled and the auth overlay (if any) is gone.
  useEffect(() => {
    if (!mounted || overlayActive || stage !== "hidden" || tourAlreadyDone()) return;
    const t = setTimeout(() => {
      try {
        window.localStorage.setItem(TOUR_DONE_KEY, "1");
      } catch {
        // ignore
      }
      setStage("welcome");
    }, 600);
    return () => clearTimeout(t);
  }, [mounted, overlayActive, stage]);

  const close = useCallback(() => {
    setStage("hidden");
    setSteps([]);
    setIndex(0);
    setRect(null);
  }, []);

  function startSteps() {
    const present = ALL_STEPS.filter((s) => findTarget(s.key));
    if (present.length === 0) {
      close();
      return;
    }
    setSteps(present);
    setIndex(0);
    setStage("steps");
  }

  const current = stage === "steps" ? steps[index] : undefined;

  const measure = useCallback(() => {
    if (!current) return;
    const el = findTarget(current.key);
    if (!el) {
      setRect(null);
      return;
    }
    setRect(el.getBoundingClientRect());
    setRadius(getComputedStyle(el).borderRadius || "16px");
  }, [current]);

  // Bring an off-screen target into view, then measure it.
  useLayoutEffect(() => {
    if (!current) return;
    const el = findTarget(current.key);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: "center" });
    }
    measure();
  }, [current, measure]);

  useEffect(() => {
    if (!current) return;
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [current, measure]);

  // A step whose target vanished mid-tour is skipped, not shown blank.
  useEffect(() => {
    if (!current || rect) return;
    const t = setTimeout(() => {
      if (!findTarget(current.key)) {
        if (index + 1 < steps.length) setIndex(index + 1);
        else close();
      }
    }, 300);
    return () => clearTimeout(t);
  }, [current, rect, index, steps.length, close]);

  function next() {
    if (index + 1 < steps.length) setIndex(index + 1);
    else close();
  }

  if (!mounted || stage === "hidden") return null;

  const cardBase =
    "rounded-2xl border border-black/10 dark:border-white/10 bg-surface-light dark:bg-surface-dark-raised shadow-card dark:shadow-card-dark text-ink-light dark:text-ink-dark";

  if (stage === "welcome") {
    return createPortal(
      <div className="fixed inset-0 z-[90] bg-black/60 flex items-center justify-center px-6" role="dialog" aria-modal="true" aria-label="Welcome">
        <div className={`${cardBase} relative w-full max-w-sm p-6 pt-8 text-center space-y-4`}>
          <button onClick={close} className="absolute top-3 right-4 text-sm text-ink-muted hover:text-ink-light dark:hover:text-ink-dark">
            Skip
          </button>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-semibold">Welcome to vLitePay</h2>
            <p className="text-sm text-ink-muted">Here&apos;s a quick look around Home.</p>
          </div>
          <button onClick={startSteps} className="btn-vlite-primary w-full">
            Get started
          </button>
        </div>
      </div>,
      document.body
    );
  }

  // --- Steps: spotlight + short line under (or above) the highlight ---
  const vw = typeof window !== "undefined" ? window.innerWidth : 360;
  const vh = typeof window !== "undefined" ? window.innerHeight : 640;
  const cardWidth = Math.min(300, vw - 24);
  const isLast = index === steps.length - 1;

  let top = 0;
  let left = 12;
  if (rect) {
    const below = rect.bottom + PAD + 12;
    top = below + 130 > vh ? Math.max(12, rect.top - PAD - 12 - 130) : below;
    left = Math.min(Math.max(12, rect.left + rect.width / 2 - cardWidth / 2), vw - cardWidth - 12);
  }

  return createPortal(
    <div className="fixed inset-0 z-[90]" role="dialog" aria-modal="true" aria-label="Home tour">
      {/* Blocks taps on the dimmed page */}
      <div className="absolute inset-0" />
      {rect && (
        <>
          <div
            className="absolute pointer-events-none"
            style={{
              top: rect.top - PAD,
              left: rect.left - PAD,
              width: rect.width + PAD * 2,
              height: rect.height + PAD * 2,
              borderRadius: radius,
              boxShadow: "0 0 0 9999px rgba(0,0,0,0.6)",
            }}
          />
          <div className={`${cardBase} absolute p-4 space-y-3`} style={{ top, left, width: cardWidth }}>
            <p className="text-sm">{current?.text}</p>
            <div className="flex items-center justify-between">
              <button onClick={close} className="text-sm text-ink-muted hover:text-ink-light dark:hover:text-ink-dark">
                Skip
              </button>
              <div className="flex items-center gap-3">
                <span className="text-xs text-ink-muted stat-mono">
                  {index + 1}/{steps.length}
                </span>
                <button onClick={next} className="btn-vlite-primary !py-1.5 !px-4 text-sm">
                  {isLast ? "Done" : "Next"}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
