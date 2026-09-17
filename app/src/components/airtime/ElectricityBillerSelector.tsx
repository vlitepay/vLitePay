"use client";

import clsx from "clsx";
import { AlertTriangle, Zap } from "lucide-react";
import { ReloadlyBiller } from "@/lib/types/reloadly";

/** Same loading/error/empty/grid states as TvBillerSelector.tsx, for electricity billers instead of TV billers (no logoUrls on this Reloadly response, so each tile gets a plain Zap icon instead). Empty/error is largely a defensive fallback here — the topup page hides the Electricity tab entirely when there are none for the selected country, unlike TV. */
export function ElectricityBillerSelector({
  billers,
  loading,
  error,
  selectedId,
  onSelect,
}: {
  billers: ReloadlyBiller[];
  loading: boolean;
  error: string | null;
  selectedId: number | null;
  onSelect: (biller: ReloadlyBiller) => void;
}) {
  if (loading) {
    return (
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass-panel-flush h-16 rounded-xl animate-pulse bg-white/40 dark:bg-white/5" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center gap-2 text-xs text-danger bg-danger/10 rounded-xl px-3 py-2">
        <AlertTriangle size={14} className="shrink-0" /> No electricity billers for this country (or utilities API offline).
      </div>
    );
  }

  if (billers.length === 0) {
    return <p className="text-xs text-ink-muted">No electricity billers for this country (or utilities API offline).</p>;
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      {billers.map((biller) => (
        <button
          key={biller.id}
          onClick={() => onSelect(biller)}
          className={clsx(
            "rounded-xl py-2.5 px-2 flex flex-col items-center gap-1.5 transition-colors",
            selectedId === biller.id ? "bg-vlite-gradient text-white shadow-glow" : "glass-panel-flush text-ink-muted"
          )}
        >
          <div className={clsx("h-6 w-6 rounded-full flex items-center justify-center shrink-0", selectedId === biller.id ? "bg-white/20" : "bg-vlite-gradient text-white")}>
            <Zap size={13} />
          </div>
          <span className="text-[11px] font-medium text-center leading-tight line-clamp-2">{biller.name}</span>
        </button>
      ))}
    </div>
  );
}
