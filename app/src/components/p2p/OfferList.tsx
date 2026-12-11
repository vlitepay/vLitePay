"use client";

import { useMemo, useState } from "react";
import { formatUnits } from "viem";
import { BadgeCheck, Inbox } from "lucide-react";
import { trustBadge } from "@/lib/merchantTrust";
import { useP2PStore } from "@/store/useP2PStore";
import { useOffers } from "@/hooks/useOffers";
import { useResolveUsername } from "@/hooks/useUsernameRegistry";
import { useMerchantAvatars } from "@/hooks/useMerchantAvatars";
import { useRecentSettledTrades } from "@/hooks/useRecentSettledTrades";
import { TOKENS } from "@/lib/constants";
import { OfferCard } from "./OfferCard";
import { SearchMerchantInput } from "./SearchMerchantInput";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function OfferSkeleton() {
  return (
    <div className="glass-panel px-4 py-3.5 space-y-2.5 animate-pulse">
      <div className="flex items-center gap-2.5">
        <div className="h-10 w-10 rounded-full bg-black/8 dark:bg-white/10" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-28 rounded-md bg-black/8 dark:bg-white/10" />
          <div className="h-2.5 w-16 rounded-md bg-black/6 dark:bg-white/8" />
        </div>
        <div className="h-5 w-14 rounded-full bg-black/8 dark:bg-white/10" />
      </div>
      <div className="flex items-center justify-between">
        <div className="h-7 w-32 rounded-md bg-black/8 dark:bg-white/10" />
        <div className="h-8 w-[72px] rounded-full bg-black/8 dark:bg-white/10" />
      </div>
      <div className="h-2.5 w-3/4 max-w-[240px] rounded-md bg-black/6 dark:bg-white/8" />
    </div>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="glass-panel flex flex-col items-center justify-center gap-2.5 py-14 px-6 text-center">
      <div className="h-12 w-12 rounded-2xl glass-panel-flush flex items-center justify-center">
        <Inbox size={22} className="text-ink-muted" />
      </div>
      <p className="text-sm font-semibold tracking-tight">{title}</p>
      <p className="text-xs text-ink-muted max-w-[240px] leading-relaxed">{description}</p>
    </div>
  );
}

export function OfferList() {
  const selectedToken = useP2PStore((s) => s.selectedToken);
  const tab = useP2PStore((s) => s.tab);
  const selectedFiat = useP2PStore((s) => s.selectedFiat);
  const offerSide = useP2PStore((s) => s.offerSideForTab());
  const [search, setSearch] = useState("");
  // "Trusted only": hides merchants without a Top rated / Trusted badge (see lib/merchantTrust.ts).
  const [trustedOnly, setTrustedOnly] = useState(false);

  const { offers, isLoading } = useOffers(selectedToken, selectedFiat, offerSide);

  // Every OfferCard already displays merchants BY USERNAME (useUsernameOf),
  // so a search box that only matched raw addresses meant typing the exact
  // name shown on-screen returned nothing. Same "looks like a username"
  // heuristic and normalization RecipientInput.tsx already uses for
  // Transfer — lowercase, strip anything not [a-z0-9_], only attempt
  // resolution once it's at least 3 chars and not an address/amount.
  const normalizedQuery = search.trim().toLowerCase();
  const looksLikeUsername =
    normalizedQuery.length >= 3 && !normalizedQuery.startsWith("0x") && !/^[\d,.]+$/.test(normalizedQuery);
  const { data: resolvedFromUsername } = useResolveUsername(
    looksLikeUsername ? normalizedQuery.replace(/[^a-z0-9_]/g, "") : ""
  );
  const resolvedAddress =
    resolvedFromUsername && resolvedFromUsername !== ZERO_ADDRESS ? resolvedFromUsername.toLowerCase() : null;

  // One shared bounded on-chain scan (eth_call only) resolves every visible
  // merchant's rating average at once — see useRecentSettledTrades.ts.
  // Passed down the same way avatars already are, so no OfferCard walks
  // the chain on its own.
  const { getMerchantRating } = useRecentSettledTrades();

  const filteredOffers = useMemo(() => {
    const query = normalizedQuery;
    if (!query) return offers;

    const asAmount = Number(query.replace(/,/g, ""));
    const token = TOKENS[selectedToken];

    return offers.filter((offer) => {
      const merchantAddr = offer.merchant.toLowerCase();

      if (merchantAddr.includes(query)) return true;
      if (resolvedAddress && merchantAddr === resolvedAddress) return true;

      if (!Number.isNaN(asAmount) && asAmount > 0) {
        const min = Number(formatUnits(offer.minAmount, token.decimals));
        const max = Number(formatUnits(offer.maxAmount, token.decimals));
        return asAmount >= min && asAmount <= max;
      }

      return false;
    });
  }, [offers, normalizedQuery, resolvedAddress, selectedToken]);

  // The "Trusted only" chip narrows the list to merchants with a badge. Applied after the search so it follows rating updates.
  const visibleOffers = trustedOnly
    ? filteredOffers.filter((o) => trustBadge(Number(o.tradesCount), getMerchantRating(o.merchant)) !== null)
    : filteredOffers;

  // One batched request resolves every visible merchant's avatar from
  // Supabase — works for any viewer, not just each merchant viewing their
  // own offers (see hooks/useMerchantAvatars.ts).
  const avatars = useMerchantAvatars(filteredOffers.map((o) => o.merchant));

  if (isLoading) {
    return (
      <div className="space-y-2.5">
        <SearchMerchantInput value={search} onChange={setSearch} />
        {[0, 1, 2].map((i) => (
          <OfferSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (offers.length === 0) {
    return (
      <div className="space-y-2.5">
        <SearchMerchantInput value={search} onChange={setSearch} />
        <EmptyState
          title="No offers for this pair yet"
          description="Try another currency pair, or check back soon. Merchants add new offers regularly."
        />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <SearchMerchantInput value={search} onChange={setSearch} />

      <button
        type="button"
        onClick={() => setTrustedOnly((v) => !v)}
        aria-pressed={trustedOnly}
        className={
          "inline-flex items-center gap-1.5 rounded-full px-3 min-h-[36px] text-xs font-semibold transition-all duration-150 active:scale-[0.97] " +
          (trustedOnly ? "bg-vlite-navy-light text-white shadow-sm" : "glass-panel-flush text-ink-muted")
        }
      >
        <BadgeCheck size={14} aria-hidden />
        Trusted merchants only
      </button>

      {visibleOffers.length === 0 ? (
        <EmptyState
          title="No matching offers"
          description={
            trustedOnly
              ? "No trusted merchants for this pair yet. Turn the filter off to see every offer."
              : "Try a different username, merchant address, or amount."
          }
        />
      ) : (
        <div className="space-y-2">
          {visibleOffers.map((offer, i) => (
            <OfferCard
              key={offer.id.toString()}
              offer={offer}
              index={i}
              avatarUrl={avatars[offer.merchant.toLowerCase()]}
              rating={getMerchantRating(offer.merchant)}
              action={tab}
            />
          ))}
        </div>
      )}
    </div>
  );
}
