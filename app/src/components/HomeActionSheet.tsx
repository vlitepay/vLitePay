"use client";

import { useEffect, useState, type FocusEventHandler, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import clsx from "clsx";
import { X, type LucideIcon } from "lucide-react";
import { TileArt } from "@/components/TileArt";

export interface SheetTile {
  label: string;
  icon: LucideIcon;
  /** Optional artwork (e.g. "/icons/transfer/deposit.webp") shown instead of `icon`; `icon` is still the fallback if it can't load. */
  image?: string;
  /** Tailwind text color for the icon (ignored when `gradient`). */
  tint?: string;
  /** Solid cyan→purple icon chip (same look P2P had in the old shortcut row). */
  gradient?: boolean;
  /** Omit both href and onSelect for a non-interactive tile (e.g. "Coming"). An onSelect-only tile is a button. */
  href?: string;
  onSelect?: () => void;
  /** Small caption under the label, e.g. "Coming". */
  caption?: string;
  /** Span both columns (a second row on its own). */
  fullWidth?: boolean;
}

/**
 * Bottom sheet for the Home card's Add funds / Transfer funds buttons:
 * dims the page, slides up from the bottom, closes on the dim tap, the X
 * or Escape. Tiles are large, two per row, icon above the label. The
 * buttons that open it never navigate — only a tile does.
 */
export function HomeActionSheet({
  open,
  title,
  tiles = [],
  children,
  sheetClassName,
  bodyClassName,
  onBodyFocus,
  footer,
  onClose,
}: {
  open: boolean;
  title: string;
  tiles?: SheetTile[];
  /** When given, shown instead of the tile grid (e.g. the Buy with card widget). */
  children?: ReactNode;
  /** Extra classes on the sheet itself (e.g. a fixed height + flex column). Omitted → exactly the original sheet. */
  sheetClassName?: string;
  /** Classes for the scrolling body when `children` is given. Omitted → the original max-h-[75dvh] scroll area. */
  bodyClassName?: string;
  /** Focus (capture) handler on the body, e.g. to keep a focused amount field in view above the keyboard. */
  onBodyFocus?: FocusEventHandler<HTMLDivElement>;
  /** Pinned below the scrolling body, inside the sheet (e.g. a primary action). Needs a flex-column sheet (see sheetClassName). */
  footer?: ReactNode;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const duration = reduceMotion ? 0 : 0.25;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={title}>
          <motion.div
            className="absolute inset-0 bg-black/50"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration }}
          />
          <motion.div
            className={clsx(
              "absolute inset-x-0 bottom-0 mx-auto w-full max-w-lg rounded-t-3xl border border-black/10 dark:border-white/10 bg-surface-light dark:bg-surface-dark-raised px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
              sheetClassName
            )}
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="mx-auto h-1 w-10 shrink-0 rounded-full bg-black/15 dark:bg-white/20" aria-hidden />
            <div className="relative flex shrink-0 items-center justify-center py-4">
              <h2 className="text-base font-semibold">{title}</h2>
              <button
                onClick={onClose}
                aria-label="Close"
                className="absolute right-0 h-9 w-9 rounded-full glass-panel-flush flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>

            {children ? (
              <>
                <div className={bodyClassName ?? "max-h-[75dvh] overflow-y-auto"} onFocusCapture={onBodyFocus}>
                  {children}
                </div>
                {footer && <div className="shrink-0 pt-3">{footer}</div>}
              </>
            ) : (
            <div className="grid grid-cols-2 gap-3">
              {tiles.map((t) => {
                const inner = (
                  <>
                    <TileArt
                      image={t.image}
                      size={48}
                      boxClassName="h-14 w-14"
                      fallback={
                        <div
                          className={clsx(
                            "h-14 w-14 rounded-2xl flex items-center justify-center",
                            t.gradient ? "bg-vlite-gradient text-white" : "glass-panel-flush"
                          )}
                        >
                          <t.icon size={28} className={t.gradient ? undefined : t.tint} />
                        </div>
                      }
                    />
                    <span className="text-sm font-semibold">{t.label}</span>
                    {t.caption && <span className="text-[11px] text-ink-muted -mt-2">{t.caption}</span>}
                  </>
                );
                const base = clsx("glass-panel flex flex-col items-center gap-3 py-6 text-center", t.fullWidth && "col-span-2");
                return t.href ? (
                  <Link
                    key={t.label}
                    href={t.href}
                    onClick={() => {
                      t.onSelect?.();
                      onClose();
                    }}
                    className={clsx(base, "transition-transform duration-150 active:scale-95")}
                  >
                    {inner}
                  </Link>
                ) : t.onSelect ? (
                  <button
                    key={t.label}
                    type="button"
                    onClick={() => {
                      t.onSelect?.();
                      onClose();
                    }}
                    className={clsx(base, "transition-transform duration-150 active:scale-95")}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={t.label} aria-disabled="true" className={clsx(base, "opacity-60")}>
                    {inner}
                  </div>
                );
              })}
            </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
