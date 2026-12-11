"use client";

import Link from "next/link";
import { Store } from "lucide-react";
import { GlobalReferenceRateCard } from "@/components/p2p/GlobalReferenceRateCard";
import { CurrencyPairSelector } from "@/components/p2p/CurrencyPairSelector";
import { BuySellTabs } from "@/components/p2p/BuySellTabs";
import { OfferList } from "@/components/p2p/OfferList";
import { LiveTicker } from "@/components/LiveTicker";

export default function P2PPage() {
  return (
    <div className="space-y-4 animate-slide-up pb-2">
      {/* Page header */}
      <div className="flex items-end justify-between gap-3 px-0.5 pt-0.5">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">P2P</h1>
          <p className="mt-0.5 text-sm text-ink-muted">Buy and sell with local merchants</p>
        </div>
        <Link
          href="/p2p/myshop"
          className="shrink-0 glass-panel-flush rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-semibold transition-all duration-150 hover:bg-white/60 dark:hover:bg-white/10 active:scale-[0.97]"
        >
          <Store size={14} className="text-vlite-purple dark:text-vlite-cyan" />
          MyShop
        </Link>
      </div>

      {/* Primary controls: pair + Buy/Sell in one surface */}
      <div className="glass-panel p-3 space-y-3">
        <CurrencyPairSelector />
        <BuySellTabs />
      </div>

      {/* Market context */}
      <GlobalReferenceRateCard />

      <LiveTicker />

      {/* Offers */}
      <OfferList />
    </div>
  );
}
