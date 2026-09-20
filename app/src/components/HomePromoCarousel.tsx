"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Repeat, Send, ArrowDownUp, Smartphone, X } from "lucide-react";
import clsx from "clsx";

const DISMISS_KEY = "vlitepay-home-promo-dismissed";
const AUTO_ROTATE_MS = 6000; // slow — this is ambient, not attention-grabbing
const RESUME_AFTER_TOUCH_MS = 3000;
const SWIPE_THRESHOLD_PX = 40;

/**
 * Exactly four slides, fixed — no APY, no bonus, no extra tokens, no fifth
 * slide, no remote/CMS-driven content. Icons reused from QuickActions.tsx
 * (Repeat for P2P, Send, Smartphone for Top Up) and AppKitSwapPanel.tsx
 * (ArrowDownUp for Swap) rather than new icon imports.
 */
const SLIDES = [
  { icon: Repeat, title: "P2P", copy: "Trade USDC for NGN / PHP" },
  { icon: Send, title: "Send", copy: "Arc transfer + CCTP USDC" },
  { icon: ArrowDownUp, title: "Swap", copy: "USDC / EURC / cirBTC · 0% platform fee" },
  { icon: Smartphone, title: "Top Up", copy: "Airtime, data, TV, electricity" },
] as const;

/**
 * Purely a decorative, in-app promo strip for Home — NOT a nav item, NOT
 * clickable through to anywhere. The four existing QuickActions shortcuts
 * below it stay the only way to actually get to P2P/Send/Swap/Top Up from
 * this carousel's content; tapping a slide does nothing but let it be
 * swiped, exactly like the dots.
 */
export function HomePromoCarousel() {
  // Default true (hidden) until the localStorage check below resolves, so
  // a dismissed-this-session user never sees a flash of it on navigation.
  const [dismissed, setDismissed] = useState(true);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem(DISMISS_KEY) !== "1") setDismissed(false);
    } catch {
      // localStorage unavailable (e.g. private mode) — show it rather than hide by default.
      setDismissed(false);
    }
    return () => {
      if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (dismissed || paused) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % SLIDES.length);
    }, AUTO_ROTATE_MS);
    return () => clearInterval(id);
  }, [dismissed, paused]);

  function handleDismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Best-effort — if storage is unavailable, just hide it for this render.
    }
    setDismissed(true);
  }

  function handleTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
    setPaused(true);
    if (resumeTimeoutRef.current) clearTimeout(resumeTimeoutRef.current);
  }

  function handleTouchEnd(e: React.TouchEvent) {
    if (touchStartX.current !== null) {
      const dx = e.changedTouches[0].clientX - touchStartX.current;
      if (Math.abs(dx) > SWIPE_THRESHOLD_PX) {
        setIndex((i) => (dx < 0 ? (i + 1) % SLIDES.length : (i - 1 + SLIDES.length) % SLIDES.length));
      }
    }
    touchStartX.current = null;
    // Resume auto-rotate a moment after release rather than instantly, so
    // a slow swipe/read doesn't immediately get interrupted again.
    resumeTimeoutRef.current = setTimeout(() => setPaused(false), RESUME_AFTER_TOUCH_MS);
  }

  if (dismissed) return null;

  const Slide = SLIDES[index];

  return (
    <div
      className="relative overflow-hidden px-5 py-4 rounded-2xl border border-black/[0.06] dark:border-white/10 backdrop-blur-xl bg-black/40 dark:bg-white/[0.04] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.5)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <button
        onClick={handleDismiss}
        aria-label="Dismiss"
        className="absolute top-2.5 right-2.5 h-6 w-6 rounded-full bg-black/25 hover:bg-black/40 flex items-center justify-center text-white/80 z-10"
      >
        <X size={13} />
      </button>

      <AnimatePresence mode="wait">
        <motion.div
          key={index}
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: 0.25 }}
          className="flex items-center gap-3 pr-6"
        >
          <div className="h-10 w-10 rounded-2xl bg-vlite-gradient flex items-center justify-center text-white shrink-0 shadow-glow">
            <Slide.icon size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">{Slide.title}</p>
            <p className="text-xs text-white/60 truncate">{Slide.copy}</p>
          </div>
        </motion.div>
      </AnimatePresence>

      <div className="flex items-center justify-center gap-1.5 mt-3">
        {SLIDES.map((_, i) => (
          <button
            key={i}
            onClick={() => setIndex(i)}
            aria-label={`Slide ${i + 1} of ${SLIDES.length}`}
            className={clsx("h-1.5 rounded-full transition-all", i === index ? "w-4 bg-vlite-cyan" : "w-1.5 bg-white/25")}
          />
        ))}
      </div>
    </div>
  );
}
