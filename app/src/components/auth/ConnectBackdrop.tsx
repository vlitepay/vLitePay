"use client";

import { motion, useReducedMotion } from "framer-motion";

/** Ambient background for the sign-in screen: two slow colour glows, a faint dot grid and a soft vignette. Decorative only. */
export function ConnectBackdrop() {
  const reduce = useReducedMotion();
  const drift = (x: number, y: number, seconds: number) =>
    reduce ? undefined : { x: [0, x, 0], y: [0, y, 0], transition: { duration: seconds, repeat: Infinity, ease: "easeInOut" as const } };

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
      <motion.div
        className="absolute -top-32 -left-24 h-[420px] w-[420px] rounded-full bg-vlite-cyan/25 blur-3xl dark:bg-vlite-cyan/20"
        animate={drift(60, 40, 14)}
      />
      <motion.div
        className="absolute -bottom-40 -right-24 h-[460px] w-[460px] rounded-full bg-vlite-purple/30 blur-3xl dark:bg-vlite-purple/25"
        animate={drift(-50, -50, 17)}
      />
      <div
        className="absolute inset-0 opacity-[0.35] dark:opacity-[0.22]"
        style={{
          backgroundImage: "radial-gradient(currentColor 1px, transparent 1px)",
          backgroundSize: "26px 26px",
          color: "rgba(120,120,150,0.35)",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />
    </div>
  );
}
