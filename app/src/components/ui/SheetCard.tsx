"use client";

import { type HTMLAttributes, type ReactNode } from "react";
import clsx from "clsx";

/**
 * Main content card inside bottom sheets (Send, Swap, Earn, Deposit, P2P accept, etc.).
 * Same language as the Home portfolio / Pay preview: glass-panel + portfolio-wash + soft radius.
 * Put interactive content as children; the wash sits behind and never captures clicks.
 */
export function SheetCard({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={clsx("sheet-card", className)} {...rest}>
      <div className="portfolio-wash absolute inset-0 pointer-events-none" aria-hidden />
      <div className="relative">{children}</div>
    </div>
  );
}
