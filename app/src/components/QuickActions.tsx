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
    <div className="relative grid grid-cols-5 gap-1 mt-6">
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
            transition={{ delay: 0.08 + i * 0.05, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            whileTap={{ scale: 0.94 }}
            className="group flex flex-col items-center gap-1.5 min-h-[72px] rounded-2xl py-1 focus-visible:outline-offset-0"
          >
            <span
              className={
                a.primary
                  ? "h-12 w-12 rounded-full flex items-center justify-center bg-vlite-gradient text-white shadow-glow transition-transform group-hover:scale-105"
                  : "h-12 w-12 rounded-full flex items-center justify-center glass-panel-flush transition-transform group-hover:scale-105"
              }
            >
              <Icon size={20} strokeWidth={2.2} />
            </span>
            <span className="text-xs font-semibold">{a.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
