"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { ChevronRight, Star } from "lucide-react";
import { useRecentSettledTrades } from "@/hooks/useRecentSettledTrades";
import { useUsernameOf } from "@/hooks/useUsernameRegistry";
import { TokenIcon } from "@/components/TokenIcon";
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

/** One headline: a single line that truncates, never wraps. Its own component because the username lookup is a per-address hook. */
function Headline({ item }: { item: TickerItem }) {
  const { data: username } = useUsernameOf(item.merchant ?? undefined);
  const who = item.merchant ? (username ? `@${username}` : shortAddr(item.merchant)) : null;
  return (
    <span className="flex items-center gap-2 min-w-0 text-xs">
      <TokenIcon symbol={item.token} size={18} />
      <span className="font-semibold shrink-0">{item.pair}</span>
      {who && <span className="text-ink-muted truncate">with {who}</span>}
      {item.stars != null && (
        <span className="flex items-center gap-0.5 font-semibold text-vlite-gold shrink-0 stat-mono">
          <Star size={11} fill="currentColor" aria-hidden /> {item.stars.toFixed(1)}
        </span>
      )}
      {item.at > 0 && <span className="text-ink-muted shrink-0 hidden min-[380px]:inline">{relativeTime(item.at * 1000)}</span>}
    </span>
  );
}

/**
 * "Live on vLitePay" as a single quiet headline: the latest completed P2P trades, one at a time, sliding up every few seconds.
 * Pauses while hovered or focused, stays still for reduced motion, and renders nothing until there is at least one real trade.
 * With `href` the whole pill is a link (Home to the P2P tab); without it, it is plain text (on the P2P page itself).
 */
export function LiveTicker({ href }: { href?: string }) {
  const { trades } = useRecentSettledTrades();
  const reduce = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const items: TickerItem[] = useMemo(
    () =>
      trades
        .map((t) => {
          const ratingTimestamps = t.ratings.map((r) => Number(r.timestamp));
          // Same "most recent activity" rule the old feed card used: last rating, else fiat-sent time, else lock time.
          const at = ratingTimestamps.length > 0 ? Math.max(...ratingTimestamps) : Number(t.fiatMarkedAt || t.lockedAt);
          const stars = t.ratings.length > 0 ? t.ratings.reduce((s, r) => s + r.stars, 0) / t.ratings.length : null;
          return { id: t.id.toString(), token: t.tokenSymbol, pair: `${t.tokenSymbol} → ${t.fiatCurrency}`, merchant: t.merchant ?? null, stars, at };
        })
        .sort((a, b) => b.at - a.at)
        .slice(0, MAX_ITEMS),
    [trades]
  );

  useEffect(() => {
    if (items.length < 2 || paused || reduce) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % items.length), ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [items.length, paused, reduce]);

  if (items.length === 0) return null;
  const item = items[index % items.length];

  const body = (
    <>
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
      {href && <ChevronRight size={16} className="text-ink-muted shrink-0" aria-hidden />}
    </>
  );

  const shell = "glass-panel-flush rounded-full px-4 min-h-[44px] flex items-center gap-3 w-full";
  const handlers = {
    onMouseEnter: () => setPaused(true),
    onMouseLeave: () => setPaused(false),
    onFocus: () => setPaused(true),
    onBlur: () => setPaused(false),
  };

  return href ? (
    <Link href={href} aria-label="Live P2P trades. Open P2P" className={shell + " transition-colors hover:bg-white/60 dark:hover:bg-white/10"} {...handlers}>
      {body}
    </Link>
  ) : (
    <div className={shell} {...handlers}>
      {body}
    </div>
  );
}
