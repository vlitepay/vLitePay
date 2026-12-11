"use client";

import { PaymentChip } from "@/components/p2p/PaymentChip";
import Link from "next/link";
import { formatUnits } from "viem";
import { motion } from "framer-motion";
import { Star, ShieldCheck } from "lucide-react";
import { Offer } from "@/lib/types/p2p";
import { TOKENS } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { useUsernameOf } from "@/hooks/useUsernameRegistry";
import type { MerchantRatingSummary } from "@/hooks/useRecentSettledTrades";
import { MerchantAvatar } from "@/components/p2p/MerchantAvatar";
import { parseTerms } from "@/lib/paymentMethods";
import { trustBadge } from "@/lib/merchantTrust";

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function OfferCard({
  offer,
  index,
  avatarUrl,
  rating,
  action = "buy",
}: {
  offer: Offer;
  index: number;
  /** Which side of the list the person is on (the Buy / Sell tab) — labels the row's action pill. */
  action?: "buy" | "sell";
  /** Resolved from Supabase by the parent (OfferList), batched across all
   * visible offers — see hooks/useMerchantAvatars.ts. Deliberately NOT
   * looked up here via the local profile store, which only ever has the
   * current browser's own data and would show initials for every other
   * viewer regardless of what the merchant actually uploaded. */
  avatarUrl?: string | null;
  /** Resolved by the parent (OfferList) from one shared bounded on-chain
   * scan — see hooks/useRecentSettledTrades.ts. `null`/`undefined` means no
   * ratings were found for this merchant within that scan window (either
   * genuinely none yet, or the scan just doesn't reach back far enough) —
   * either way we show "New" rather than a per-card chain walk or an
   * invented number. */
  rating?: MerchantRatingSummary | null;
}) {
  const token = TOKENS[offer.tokenSymbol];
  const rate = Number(formatUnits(offer.rate, 18));
  const min = Number(formatUnits(offer.minAmount, token.decimals));
  const max = Number(formatUnits(offer.maxAmount, token.decimals));
  const volume = Number(formatUnits(offer.volume, token.decimals));
  // Accepted payment-method labels from the offer's trailing PAY: line (same parse as the Accept offer sheet). None -> no chips.
  const payMethods = parseTerms(offer.terms).methods;

  // Same reverseResolve lookup already used successfully on the Profile
  // page — falls back to the truncated address below when the merchant
  // hasn't registered a username.
  const { data: merchantUsername } = useUsernameOf(offer.merchant);
  const displayName = merchantUsername || shortAddr(offer.merchant);
  const badge = trustBadge(Number(offer.tradesCount), rating);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.24), duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      <Link
        href={`/p2p/offer/${offer.id}`}
        className="glass-panel block px-4 py-3.5 space-y-2.5 hover:-translate-y-0.5 hover:shadow-card dark:hover:shadow-card-dark active:scale-[0.985] transition-[transform,box-shadow] duration-150"
      >
        {/* 1. Merchant: avatar, then username (bold) + verified badge + rating on one line. The username truncates first,
            so the badge and rating always stay visible. */}
        <div className="flex items-center gap-2.5 min-w-0">
          <MerchantAvatar
            url={avatarUrl}
            alt={displayName}
            initials={shortAddr(offer.merchant).slice(2, 4).toUpperCase()}
            className="h-10 w-10"
          />
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <span className="font-semibold text-[15px] tracking-tight truncate min-w-0">{displayName}</span>
            <ShieldCheck size={14} className="text-success shrink-0" />
            <span className="flex items-center gap-1 text-xs text-ink-muted shrink-0 ml-0.5">
              {rating ? (
                <>
                  <Star size={11} fill="currentColor" className="text-vlite-gold" />
                  <span className="stat-mono">{rating.average.toFixed(1)}</span>
                </>
              ) : (
                <span className="font-medium text-vlite-purple dark:text-vlite-cyan">New</span>
              )}
            </span>
          </div>
          {badge && (
            <span
              className={
                badge.tier === "top"
                  ? "shrink-0 rounded-full bg-vlite-gold/20 text-[10px] font-semibold px-2 py-0.5 text-amber-600 dark:text-vlite-gold"
                  : "shrink-0 rounded-full bg-success/15 text-[10px] font-semibold px-2 py-0.5 text-success"
              }
            >
              {badge.label}
            </span>
          )}
        </div>

        {/* 2. Rate (primary) with the action on the same row, same size and right edge on every card.
            The whole card is the link into the same offer/accept route; the pill is the visual action. */}
        <div className="flex items-center justify-between gap-3">
          <p className="stat-mono leading-none min-w-0">
            <span className="text-[1.65rem] font-bold tracking-tight">{rate.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>{" "}
            <span className="text-[11px] font-medium text-ink-muted">{offer.fiatCurrency}</span>
          </p>
          <span className="shrink-0 min-w-[72px] text-center rounded-full bg-vlite-navy-light px-4 py-1.5 text-[13px] font-semibold text-white shadow-sm">
            {action === "sell" ? "Sell" : "Buy"}
          </span>
        </div>

        {/* 3. Meta: Trades · Volume · Limits on one secondary line (wraps only if the screen is too narrow).
            The offer has no "quantity available" field, so none is shown. */}
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-ink-muted stat-mono leading-snug">
          <span>{offer.tradesCount.toString()} trades</span>
          <span aria-hidden className="opacity-50">·</span>
          <span>
            Vol {formatTokenAmount(volume, offer.tokenSymbol)} {offer.tokenSymbol}
          </span>
          <span aria-hidden className="opacity-50">·</span>
          <span>
            Limits {formatTokenAmount(min, offer.tokenSymbol)}–{formatTokenAmount(max, offer.tokenSymbol)} {offer.tokenSymbol}
          </span>
        </p>

        {/* 4. Payment methods: only when the offer has a PAY: line */}
        {payMethods.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {payMethods.map((m) => (
              <PaymentChip key={m} label={m} />
            ))}
          </div>
        )}
      </Link>
    </motion.div>
  );
}
