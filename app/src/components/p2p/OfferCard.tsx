"use client";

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

  // Same reverseResolve lookup already used successfully on the Profile
  // page — falls back to the truncated address below when the merchant
  // hasn't registered a username.
  const { data: merchantUsername } = useUsernameOf(offer.merchant);
  const displayName = merchantUsername || shortAddr(offer.merchant);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.05, 0.3), duration: 0.3 }}
    >
      <Link
        href={`/p2p/offer/${offer.id}`}
        className="glass-panel flex items-center gap-3 px-3 py-2.5 hover:-translate-y-0.5 transition-transform"
      >
        <MerchantAvatar
          url={avatarUrl}
          alt={displayName}
          initials={shortAddr(offer.merchant).slice(2, 4).toUpperCase()}
          className="h-11 w-11"
        />

        <div className="min-w-0 flex-1">
          {/* Merchant line: username + verified + rating · trades, one row */}
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-medium text-sm truncate">{displayName}</span>
            <ShieldCheck size={13} className="text-success shrink-0" />
            <span className="flex items-center gap-1 text-xs text-ink-muted shrink-0">
              {rating ? (
                <>
                  <Star size={11} fill="currentColor" className="text-vlite-gold" />
                  {rating.average.toFixed(1)} · {offer.tradesCount.toString()} trades
                </>
              ) : (
                <>
                  <span className="font-medium text-vlite-purple">New</span> · {offer.tradesCount.toString()} trades
                </>
              )}
            </span>
          </div>

          {/* Rate is the primary figure; limits sit beside it as the secondary line */}
          <div className="flex flex-wrap items-baseline justify-between gap-x-2 mt-0.5">
            <p className="stat-mono leading-tight">
              <span className="text-lg font-bold">{rate.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>{" "}
              <span className="text-xs text-ink-muted">{offer.fiatCurrency}</span>
            </p>
            <p className="text-[11px] text-ink-muted stat-mono">
              {formatTokenAmount(min, offer.tokenSymbol)}–{formatTokenAmount(max, offer.tokenSymbol)} {offer.tokenSymbol}
            </p>
          </div>
        </div>

        {/* Visual action only: the whole row is the link into the same offer/accept route */}
        <span className="shrink-0 rounded-full bg-vlite-navy-light px-3.5 py-1.5 text-xs font-semibold text-white">
          {action === "sell" ? "Sell" : "Buy"}
        </span>
      </Link>
    </motion.div>
  );
}
