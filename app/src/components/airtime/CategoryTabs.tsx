"use client";

import clsx from "clsx";

export type TopupCategory = "airtime" | "data" | "tv" | "electricity";

const LABELS: Record<TopupCategory, string> = { airtime: "Airtime", data: "Data", tv: "TV", electricity: "Electricity" };

/**
 * Category tabs for the Top Up page — was previously just the 2-way
 * AirtimeDataToggle (airtime/data), then TV and Electricity were added.
 * Both are always shown regardless of whether the selected country has any
 * billers — an empty/failed billers list is communicated inline instead
 * (see TvBillerSelector.tsx / ElectricityBillerSelector.tsx), never by
 * hiding the tab. showTv/showElectricity are kept as props (rather than
 * hardcoded) so a real future reason to hide one doesn't require touching
 * this component again — both call sites currently just pass `true`.
 */
export function CategoryTabs({
  value,
  onChange,
  showTv,
  showElectricity,
}: {
  value: TopupCategory;
  onChange: (v: TopupCategory) => void;
  showTv: boolean;
  showElectricity: boolean;
}) {
  const tabs: TopupCategory[] = [
    "airtime",
    "data",
    ...(showTv ? (["tv"] as const) : []),
    ...(showElectricity ? (["electricity"] as const) : []),
  ];

  return (
    <div className="glass-panel-flush rounded-2xl p-1 flex">
      {tabs.map((t) => (
        <button
          key={t}
          onClick={() => onChange(t)}
          className={clsx(
            "flex-1 rounded-xl py-2.5 text-sm font-semibold transition-colors",
            value === t ? "bg-vlite-gradient text-white shadow-glow" : "text-ink-muted"
          )}
        >
          {LABELS[t]}
        </button>
      ))}
    </div>
  );
}
