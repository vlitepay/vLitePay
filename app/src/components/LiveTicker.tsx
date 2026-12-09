"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { ChevronDown, Star } from "lucide-react";
import { useRecentSettledTrades } from "@/hooks/useRecentSettledTrades";
import { useUsernameOf } from "@/hooks/useUsernameRegistry";
import { TokenIcon } from "@/components/TokenIcon";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import type { TokenSymbol } from "@/lib/constants";

const ROTATE_MS = 4500;
const MAX_ITEMS = 6;

interface TickerItem {
  id: string;
  token: TokenSymbol;
  pair: string;
  merchant: `0x${string}` | null;
  stars: number | null;
  at: number;
}

function relativeTime(ms: number): string {
  return formatDistanceToNow(ms, { addSuffix: true }).replace(/^about\s+/i, "");
}

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** The merchant's @username (or a short address when none is registered). Its own hook because the lookup is per address. */
function useMerchantLabel(merchant: `0x${string}` | null): string | null {
  const { data: username } = useUsernameOf(merchant ?? undefined);
  if (!merchant) return null;
  return username ? `@${username}` : shortAddr(merchant);
}

/** One headline in the pill: pair first, then the merchant, which gets all the remaining width. */
function Headline({ item }: { item: TickerItem }) {
  const who = useMerchantLabel(item.merchant);
  return (
    <span className="flex items-center gap-2 min-w-0 text-xs">
      <TokenIcon symbol={item.token} size={18} />
      <span className="font-semibold shrink-0">{item.pair}</span>
      {who && <span className="text-ink-muted truncate min-w-0">{who}</span>}
    </span>
  );
}

/** A full row in the expanded list: nothing truncated, so the whole username is visible. */
function TradeRow({ item }: { item: TickerItem }) {
  const who = useMerchantLabel(item.merchant);
  return (
    <li className="flex items-center gap-3 py-3 min-h-[56px]">
      <TokenIcon symbol={item.token} size={36} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{item.pair}</p>
        {who && <p className="text-xs text-ink-muted break-all">{who}</p>}
      </div>
      <div className="flex flex-col items-end gap-0.5 shrink-0">
        {item.stars != null && (
          <span className="flex items-center gap-0.5 text-xs font-semibold text-vlite-gold stat-mono">
            <Star size={12} fill="currentColor" aria-hidden /> {item.stars.toFixed(1)}
          </span>
        )}
        {item.at > 0 && <span className="text-xs text-ink-muted">{relativeTime(item.at * 1000)}</span>}
      </div>
    </li>
  );
}

/**
 * "Live on vLitePay" as a single quiet headline: the latest completed P2P trades, one at a time, sliding up every few seconds.
 * Tap it to expand a sheet with the full list (full usernames, ratings, times); the rest of the app dims behind it, and closing
 * (X, tap outside, Escape) returns to the normal view. Pauses while hovered or focused, stays still for reduced motion, and
 * renders nothing until there is at least one real trade. With `href`, the sheet also offers a link to the P2P tab.
 */
export function LiveTicker({ href }: { href?: string }) {
  const { trades } = useRecentSettledTrades();
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const items: TickerItem[] = useMemo(
    () =>
      trades
        .map((t) => {
          const ratingTimestamps = t.ratings.map((r) => Number(r.timestamp));
          // "Most recent activity": last rating, else fiat-sent time, else lock time.
          const at = ratingTimestamps.length > 0 ? Math.max(...ratingTimestamps) : Number(t.fiatMarkedAt || t.lockedAt);
          const stars = t.ratings.length > 0 ? t.ratings.reduce((s, r) => s + r.stars, 0) / t.ratings.length : null;
          return { id: t.id.toString(), token: t.tokenSymbol, pair: `${t.tokenSymbol} → ${t.fiatCurrency}`, merchant: t.merchant ?? null, stars, at };
        })
        .sort((a, b) => b.at - a.at)
        .slice(0, MAX_ITEMS),
    [trades]
  );

  useEffect(() => {
    if (items.length < 2 || paused || open || reduce) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % items.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [items.length, paused, open, reduce]);

  if (items.length === 0) return null;
  const item = items[index % items.length];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label="Live P2P trades. Tap to see all"
        className="glass-panel-flush rounded-full px-4 min-h-[44px] flex items-center gap-3 w-full text-left transition-colors hover:bg-white/60 dark:hover:bg-white/10"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        onFocus={() => setPaused(true)}
        onBlur={() => setPaused(false)}
      >
        <span className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
          <span className="relative flex h-2 w-2" aria-hidden>
            <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 animate-ping motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
          </span>
          Live
        </span>
        <span className="h-4 w-px bg-black/10 dark:bg-white/15 shrink-0" aria-hidden />
        <span className="relative flex-1 min-w-0 h-5 overflow-hidden" aria-live="off">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={item.id}
              initial={reduce ? false : { y: 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: -14, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 flex items-center min-w-0"
            >
              <Headline item={item} />
            </motion.span>
          </AnimatePresence>
        </span>
        <ChevronDown size={16} className="text-ink-muted shrink-0" aria-hidden />
      </button>

      <HomeActionSheet open={open} title="Live on vLitePay" onClose={close}>
        <p className="text-xs text-ink-muted text-center -mt-2 mb-1">Latest completed P2P trades</p>
        <ul className="divide-y divide-black/[0.06] dark:divide-white/10">
          {items.map((it) => (
            <TradeRow key={it.id} item={it} />
          ))}
        </ul>
        {href && (
          <Link href={href} onClick={close} className="btn-vlite-primary w-full mt-3">
            Open P2P
          </Link>
        )}
      </HomeActionSheet>
    </>
  );
}
