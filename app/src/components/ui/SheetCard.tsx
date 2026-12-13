"use client";

import { type HTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";

/**
 * Main content card inside bottom sheets (Send, Swap, Earn, Deposit, Move, P2P, etc.).
 * Uses the shared `.sheet-card` surface: glass-panel + portfolio wash + soft radius.
 */
export function SheetCard({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("sheet-card", className)} {...rest}>
      {children}
    </div>
  );
}
