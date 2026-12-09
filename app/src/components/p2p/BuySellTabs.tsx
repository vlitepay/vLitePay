"use client";

import { useP2PStore } from "@/store/useP2PStore";
import { SegmentedTabs } from "@/components/SegmentedTabs";

export function BuySellTabs() {
  const tab = useP2PStore((s) => s.tab);
  const setTab = useP2PStore((s) => s.setTab);

  return (
    <SegmentedTabs
      layoutId="p2p-buy-sell"
      value={tab}
      onChange={setTab}
      options={[
        { value: "buy", label: "Buy" },
        { value: "sell", label: "Sell" },
      ]}
    />
  );
}
