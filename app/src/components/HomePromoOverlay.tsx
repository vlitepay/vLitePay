"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { PromoCard } from "@/components/PromoCard";
import type { PublicPromo } from "@/lib/promoConfig";

/** Local only: remembers WHICH promo version this browser dismissed. Never written to the server; a newly saved promo has a new version, so it shows again. */
const DISMISS_KEY = "vlitepay-home-promo-overlay-dismissed";

/**
 * The admin-controlled Home promo as a centred card ABOVE everything, with the rest of the screen dimmed behind it. Separate from
 * HomePromoCarousel. Renders nothing when there is no active promo, while loading, or after this browser dismissed this version —
 * so Home is unchanged in all of those cases. Close with the X, a tap on the dimmed area or Escape. The CTA also closes it.
 * No wallet connection or sign-in is needed to see it or to follow its CTA.
 */
export function HomePromoOverlay() {
  const [promo, setPromo] = useState<PublicPromo | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    let cancelled = false;
    try {
      setDismissedVersion(localStorage.getItem(DISMISS_KEY));
    } catch {
      // storage unavailable: it just won't remember the dismissal
    }
    fetch("/api/promo", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.promo?.title) setPromo(json.promo as PublicPromo);
      })
      .catch(() => {
        // no promo on any failure — Home is unaffected
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = !!promo && dismissedVersion !== promo.version;

  function dismiss() {
    if (!promo) return;
    setDismissedVersion(promo.version);
    try {
      localStorage.setItem(DISMISS_KEY, promo.version);
    } catch {
      // still hidden for this visit
    }
  }

  // Escape closes; the page behind doesn't scroll while the card is up.
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, promo?.version]);

  // Portaled to <body>: Home's page wrapper is animated/transformed, which would otherwise make "fixed" relative to it, not the screen.
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {visible && promo && (
        <motion.div
          key={promo.version}
          role="dialog"
          aria-modal="true"
          aria-label={promo.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[115] flex items-center justify-center bg-black/60 backdrop-blur-sm p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          onClick={dismiss}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: "spring", damping: 24, stiffness: 280 }}
            className="w-full max-w-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <PromoCard promo={promo} onClose={dismiss} onCta={dismiss} />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
