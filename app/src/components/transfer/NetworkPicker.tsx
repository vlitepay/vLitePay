"use client";

import { useState } from "react";
import clsx from "clsx";
import { Check, ChevronDown } from "lucide-react";
import { NetworkLogo } from "@/components/NetworkLogo";
import type { NetworkBalance } from "@/hooks/useNetworkBalances";

/**
 * One side of a move (From or To): the chosen network and its balance, opening an inline list of the others. Inline, not a
 * floating menu, so it can never end up behind or outside the sheet it sits in.
 */
export function NetworkPicker({
  label,
  value,
  options,
  onChange,
  balanceText,
  disabled,
}: {
  label: string;
  value: NetworkBalance;
  options: NetworkBalance[];
  onChange: (key: string) => void;
  balanceText: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
        className="flex min-h-[64px] w-full items-center gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.04] px-4 py-3 text-left dark:border-white/10 dark:bg-white/[0.04] disabled:opacity-60"
      >
        <NetworkLogo network={value.network} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-ink-muted">{label}</span>
          <span className="block truncate text-[15px] font-semibold">{value.network.label}</span>
        </span>
        <span className="stat-mono shrink-0 text-right text-xs text-ink-muted">{balanceText}</span>
        <ChevronDown size={16} className={clsx("shrink-0 text-ink-muted transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <ul role="listbox" className="glass-panel divide-y divide-black/[0.06] overflow-hidden !p-0 dark:divide-white/[0.06]">
          {options.map((o) => (
            <li key={o.network.key} role="option" aria-selected={o.network.key === value.network.key}>
              <button
                type="button"
                onClick={() => {
                  onChange(o.network.key);
                  setOpen(false);
                }}
                className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left"
              >
                <NetworkLogo network={o.network} size={28} />
                <span className="flex-1 text-sm font-semibold">{o.network.label}</span>
                {o.network.key === value.network.key && <Check size={15} className="text-vlite-cyan" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
