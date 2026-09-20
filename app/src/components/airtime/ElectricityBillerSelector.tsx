"use client";

import Image from "next/image";
import clsx from "clsx";
import { AlertTriangle } from "lucide-react";
import { ReloadlyBiller } from "@/lib/types/reloadly";

/** Same loading/error/empty/grid states as OperatorSelector.tsx / TvBillerSelector.tsx, for electricity billers instead. Logo pattern also matches operators: biller.logoUrl if Reloadly provides one, else an initial-letter fallback instead of a blank icon. Empty/error is largely a defensive fallback here — the topup page hides the Electricity tab entirely when there are none for the selected country, unlike TV. */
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
        <AlertTriangle size={14} className="shrink-0" /> {error}
      </div>
    );
  }

  if (billers.length === 0) {
    return <p className="text-xs text-ink-muted">No electricity billers for this country.</p>;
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
          {biller.logoUrl ? (
            <div className="h-6 w-6 rounded-full overflow-hidden bg-white/80 relative shrink-0">
              <Image src={biller.logoUrl} alt={biller.name} fill className="object-contain" unoptimized />
            </div>
          ) : (
            <div
              className={clsx(
                "h-6 w-6 rounded-full flex items-center justify-center shrink-0 text-[11px] font-bold",
                selectedId === biller.id ? "bg-white/20 text-white" : "bg-vlite-gradient text-white"
              )}
            >
              {biller.name.charAt(0).toUpperCase()}
            </div>
          )}
          <span className="text-[11px] font-medium text-center leading-tight line-clamp-2">{biller.name}</span>
        </button>
      ))}
    </div>
  );
}
