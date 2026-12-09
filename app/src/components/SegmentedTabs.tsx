"use client";

import { motion, useReducedMotion } from "framer-motion";
import clsx from "clsx";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Two-to-four option switch with a pill that slides to the selected option. Used for Buy/Sell and History/Settings so every
 * segmented control in the app looks and moves the same way. `layoutId` must be unique per control on a page.
 */
export function SegmentedTabs<T extends string>({
  value,
  onChange,
  options,
  layoutId,
  className,
}: {
  value: T;
  onChange: (next: T) => void;
  options: SegmentedOption<T>[];
  layoutId: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div role="tablist" className={clsx("glass-panel-flush rounded-2xl p-1 flex relative", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={clsx(
              "relative flex-1 rounded-xl min-h-[44px] py-2.5 text-sm font-semibold transition-colors",
              active ? "text-white dark:text-[#0b1f3a]" : "text-ink-muted hover:text-ink-light dark:hover:text-ink-dark"
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                aria-hidden
                className="absolute inset-0 rounded-xl bg-vlite-navy-light shadow-sm"
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
