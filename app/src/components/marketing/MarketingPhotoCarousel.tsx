"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import clsx from "clsx";

/**
 * Full-width photo carousel for the marketing landing, sitting right
 * after the product cards (app/(marketing)/marketing/page.tsx). Client
 * component — everything else on that page is a plain server component,
 * but autoplay/pause/prefers-reduced-motion all need browser APIs
 * (setInterval, matchMedia), so this is isolated to its own file.
 *
 * Photos live at public/marketing/*.webp (uploaded as-is, no conversion,
 * no rename — see that folder). No text overlay of any kind, so nothing
 * here ever sits on top of a face.
 */
const SLIDES = [
  { id: "send", src: "/marketing/send.webp", alt: "Sending stablecoins in the vLitePay app" },
  { id: "p2p", src: "/marketing/p2p.webp", alt: "P2P trading in the vLitePay app" },
  { id: "merchant", src: "/marketing/merchant.webp", alt: "A vLitePay merchant" },
  { id: "bills", src: "/marketing/bills.webp", alt: "Paying bills in the vLitePay app" },
  { id: "move", src: "/marketing/move.webp", alt: "Moving stablecoins with vLitePay" },
] as const;

const AUTO_ADVANCE_MS = 5500;

export function MarketingPhotoCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion || paused) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % SLIDES.length);
    }, AUTO_ADVANCE_MS);
    return () => clearInterval(timer);
  }, [reducedMotion, paused]);

  // prefers-reduced-motion: no autoplay, first image only — index never
  // advances above (the interval is never started), and this pins the
  // rendered slide to 0 even if index was somehow left non-zero (e.g. the
  // user's OS setting changes mid-session after they'd clicked a dot).
  const activeIndex = reducedMotion ? 0 : index;

  return (
    <div
      className="glass-panel relative w-full overflow-hidden rounded-2xl aspect-[4/3] md:aspect-[16/9]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      {SLIDES.map((slide, i) => (
        <div
          key={slide.id}
          className="absolute inset-0 transition-opacity duration-[400ms] ease-in-out"
          style={{ opacity: i === activeIndex ? 1 : 0 }}
          aria-hidden={i !== activeIndex}
        >
          <Image
            src={slide.src}
            alt={slide.alt}
            fill
            sizes="(min-width: 768px) 768px, 100vw"
            className="rounded-2xl object-cover"
            priority={i === 0}
          />
        </div>
      ))}

      {/* Dots only, no arrows — hidden entirely under reduced motion (first image only, no navigation UI). */}
      {!reducedMotion && (
        <div className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2">
          {SLIDES.map((slide, i) => (
            <button
              key={slide.id}
              onClick={() => setIndex(i)}
              aria-label={`Show ${slide.id} photo`}
              aria-current={i === activeIndex}
              className={clsx("h-1.5 w-1.5 rounded-full transition-colors", i === activeIndex ? "bg-white" : "bg-white/40")}
            />
          ))}
        </div>
      )}
    </div>
  );
}
