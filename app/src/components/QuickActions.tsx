"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

export interface QuickAction {
  key: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  /** Used by the first-run tour to find the control. */
  tourKey?: string;
  /** The one emphasised action (solid brand fill); the rest are glass. */
  primary?: boolean;
}

/** The row of round primary actions under the balance: big tap targets, icon over label. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <div className="relative grid grid-cols-5 gap-1 mt-5">
      {actions.map((a, i) => {
        const Icon = a.icon;
        return (
          <motion.button
            key={a.key}
            type="button"
            data-tour={a.tourKey}
            onClick={a.onClick}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 + i * 0.04, duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            whileTap={{ scale: 0.92 }}
            className="group flex flex-col items-center gap-1.5 min-h-[72px] rounded-2xl py-1 focus-visible:outline-offset-0"
          >
            <span
              className={
                a.primary
                  ? "h-12 w-12 rounded-full flex items-center justify-center bg-vlite-gradient text-white shadow-glow transition-transform duration-200 group-hover:scale-105"
                  : "h-12 w-12 rounded-full flex items-center justify-center glass-panel-flush transition-transform duration-200 group-hover:scale-105"
              }
            >
              <Icon size={20} strokeWidth={2.25} />
            </span>
            <span className="text-[11px] font-semibold tracking-tight">{a.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
