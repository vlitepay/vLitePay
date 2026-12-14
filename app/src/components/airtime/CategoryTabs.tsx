"use client";

import { SegmentedTabs } from "@/components/SegmentedTabs";

export type TopupCategory = "airtime" | "data";

/** The Top Up page's Airtime | Data switch — same sliding pill as Buy/Sell elsewhere. */
export function CategoryTabs({ value, onChange }: { value: TopupCategory; onChange: (v: TopupCategory) => void }) {
  return (
    <SegmentedTabs
      value={value}
      onChange={onChange}
      layoutId="topup-category"
      options={[
        { value: "airtime", label: "Airtime" },
        { value: "data", label: "Data" },
      ]}
    />
  );
}
