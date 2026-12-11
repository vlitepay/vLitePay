"use client";

import { useEffect, useId, useState, type FocusEventHandler, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import clsx from "clsx";
import { X, type LucideIcon } from "lucide-react";
import { TileArt } from "@/components/TileArt";

/** Open sheets, oldest first. Escape closes only the topmost, so a sheet opened over another (e.g. share receipt) never closes both. */
const openSheetStack: string[] = [];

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
  layer = 80,
  onClose,
}: {
  open: boolean;
  /** z-index of the sheet. A sheet opened on top of another one uses a higher layer. */
  layer?: number;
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
  // `rendered` outlives `open` just long enough to play the slide-out. It is cleared by a plain timer, not by an animation
  // callback, so a stalled animation (page backgrounded behind a native share sheet, say) can never leave an invisible
  // layer behind that swallows taps.
  const [rendered, setRendered] = useState(open);
  const reduceMotion = useReducedMotion();
  const id = useId();

  useEffect(() => setMounted(true), []);

  const duration = reduceMotion ? 0 : 0.32;

  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    const t = window.setTimeout(() => setRendered(false), duration * 1000 + 80);
    // Coming back from another app or a native sheet: make sure a closed sheet is really gone.
    function onVisible() {
      if (document.visibilityState === "visible") setRendered(false);
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [open, duration]);

  useEffect(() => {
    if (!open) return;
    openSheetStack.push(id);
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && openSheetStack[openSheetStack.length - 1] === id) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      const at = openSheetStack.lastIndexOf(id);
      if (at >= 0) openSheetStack.splice(at, 1);
    };
  }, [open, onClose, id]);

  if (!mounted || (!open && !rendered)) return null;

  return createPortal(
    <div
      className={clsx("fixed inset-0", !open && "pointer-events-none")}
      style={{ zIndex: layer }}
      role="dialog"
      aria-modal={open}
      aria-hidden={!open}
      aria-label={title}
    >
      <motion.div
        className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: open ? 1 : 0 }}
        transition={{ duration }}
      />
      <motion.div
        className={clsx(
          "absolute inset-x-0 bottom-0 mx-auto w-full max-w-lg rounded-t-[1.75rem] border border-black/10 dark:border-white/10 bg-surface-light dark:bg-surface-dark-raised px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
          sheetClassName
        )}
        initial={{ y: "100%" }}
        animate={{ y: open ? 0 : "100%" }}
        transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
      >
            {/* Drag handle */}
            <div className="mx-auto h-1.5 w-11 shrink-0 rounded-full bg-black/12 dark:bg-white/18" aria-hidden />

            <div className="relative flex shrink-0 items-center justify-center py-4">
              <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
              <button
                onClick={onClose}
                aria-label="Close"
                className="absolute right-0 h-9 w-9 rounded-full glass-panel-flush flex items-center justify-center transition-transform active:scale-90"
              >
                <X size={17} strokeWidth={2.2} />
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
                            t.gradient ? "bg-vlite-gradient text-white shadow-glow" : "glass-panel-flush"
                          )}
                        >
                          <t.icon size={28} className={t.gradient ? undefined : t.tint} />
                        </div>
                      }
                    />
                    <span className="text-sm font-semibold tracking-tight">{t.label}</span>
                    {t.caption && <span className="text-[11px] text-ink-muted -mt-2">{t.caption}</span>}
                  </>
                );
                const base = clsx(
                  "glass-panel flex flex-col items-center gap-3 py-6 text-center transition-all duration-150",
                  t.fullWidth && "col-span-2"
                );
                return t.href ? (
                  <Link
                    key={t.label}
                    href={t.href}
                    onClick={() => {
                      t.onSelect?.();
                      onClose();
                    }}
                    className={clsx(base, "active:scale-[0.97] hover:brightness-[1.02]")}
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
                    className={clsx(base, "active:scale-[0.97] hover:brightness-[1.02]")}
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
    </div>,
    document.body
  );
}
