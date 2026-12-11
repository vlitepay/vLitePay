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
      <div className="flex items-center justify-end px-0.5">
        <Link
          href="/p2p/myshop"
          className="shrink-0 glass-panel-flush rounded-full px-3.5 py-2 flex items-center gap-1.5 text-xs font-semibold transition-all duration-150 hover:bg-white/60 dark:hover:bg-white/10 active:scale-[0.97]"
        >
          <Store size={14} className="text-vlite-purple dark:text-vlite-cyan" />
          MyShop
        </Link>
      </div>

      {/* Primary controls sit above the rate card so open menus are never clipped */}
      <div className="relative z-20 space-y-3">
        <CurrencyPairSelector />
        <BuySellTabs />
      </div>

      <div className="relative z-0">
        <GlobalReferenceRateCard />
      </div>

      <LiveTicker />

      <OfferList />
    </div>
  );
}
