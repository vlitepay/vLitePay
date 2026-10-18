"use client";

import clsx from "clsx";

export type TopupCategory = "airtime" | "data";

const LABELS: Record<TopupCategory, string> = { airtime: "Airtime", data: "Data" };
const TABS: TopupCategory[] = ["airtime", "data"];

/** The Top Up page's Airtime | Data switch. */
export function CategoryTabs({ value, onChange }: { value: TopupCategory; onChange: (v: TopupCategory) => void }) {
  return (
    <div className="glass-panel-flush rounded-2xl p-1 flex">
      {TABS.map((t) => (
        <button
          key={t}
          onClick={() => onChange(t)}
          className={clsx(
            "flex-1 rounded-xl py-2.5 text-sm font-semibold transition-colors",
            value === t ? "bg-vlite-navy-light text-white" : "text-ink-muted"
          )}
        >
          {LABELS[t]}
        </button>
      ))}
    </div>
  );
}
