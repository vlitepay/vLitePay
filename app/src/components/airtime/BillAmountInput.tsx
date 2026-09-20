"use client";

import { useState } from "react";
import clsx from "clsx";
import { ReloadlyBiller } from "@/lib/types/reloadly";
import { cleanPackageDescription, formatLocalAmount } from "@/lib/reloadlyFormat";
import { formatTokenAmount } from "@/lib/utils";
import { TokenSymbol } from "@/lib/constants";

/** Fee-inclusive token amount — same helper as PackageGrid.tsx's tokenTotalFor. */
function tokenTotalFor(usdAmount: number, tokenPrice: number, feeBps: number): number {
  if (tokenPrice <= 0) return 0;
  const withFee = usdAmount * (1 + feeBps / 10_000);
  return withFee / tokenPrice;
}

/**
 * Same fixed-grid / free-input pattern as PackageGrid.tsx, adapted for a
 * ReloadlyBiller (TV/Electricity) instead of a ReloadlyOperator
 * (Airtime/Data). One real difference: Reloadly's Utility Payments API
 * doesn't hand back a per-biller fx.rate the way the Topups API does for
 * operators, so there's no ready-made USD<->local conversion. Rather than
 * add a new FX source, this derives an equivalent rate purely from the
 * biller's own min/max local-vs-USD limit pairs — data Reloadly already
 * returned for this exact biller — the same way PackageGrid falls back to
 * operator.fx.rate when Reloadly hasn't pre-computed local pricing.
 */
export function BillAmountInput({
  biller,
  selectedAmount,
  onSelect,
  token,
  tokenPrice,
  feeBps,
}: {
  biller: ReloadlyBiller | null;
  selectedAmount: number | null;
  onSelect: (amount: number | null) => void;
  /** Stablecoin the user is paying with, and its live USD price + the platform fee — used to show what each amount actually costs in that token. */
  token: TokenSymbol;
  tokenPrice: number;
  feeBps: number;
}) {
  // Local text state for the free-amount input, same reasoning as
  // PackageGrid's customValue — partial input like "10." shouldn't snap
  // back every keystroke. The parent remounts this with key={biller.id}
  // whenever the biller changes, resetting this back to "" for free.
  const [customValue, setCustomValue] = useState("");

  if (!biller) {
    return <p className="text-xs text-ink-muted">Select a biller to see the amount.</p>;
  }

  const localCode = biller.localTransactionCurrencyCode ?? null;
  const hasLocalPricing = !!localCode;

  const impliedRate =
    biller.maxTransactionAmount && biller.maxLocalTransactionAmount
      ? biller.maxLocalTransactionAmount / biller.maxTransactionAmount
      : biller.minTransactionAmount && biller.minLocalTransactionAmount
        ? biller.minLocalTransactionAmount / biller.minTransactionAmount
        : null;

  function localPriceFor(usdAmount: number): string {
    if (!hasLocalPricing) return `$${usdAmount}`;
    const localAmount = impliedRate ? usdAmount * impliedRate : null;
    return localAmount != null ? formatLocalAmount(localAmount, localCode as string) : `$${usdAmount}`;
  }

  // Fixed local-currency package tiers (e.g. TV subscription bundles) —
  // same idea as PackageGrid's fixedAmounts/localFixedAmounts grid. Only
  // ever shown when there's an impliedRate to safely derive the USD amount
  // actually charged to Reloadly back from each local figure — never
  // guesses one.
  const fixedLocalAmounts = impliedRate ? (biller.localAmounts ?? []) : [];
  const hasFixedPackages = fixedLocalAmounts.length > 0;

  function handleCustomChange(v: string) {
    setCustomValue(v);
    const num = Number(v);
    onSelect(num > 0 ? num : null);
  }

  return (
    <div className="space-y-2.5">
      {hasFixedPackages ? (
        <div className="grid grid-cols-2 gap-2">
          {fixedLocalAmounts.map((localAmount) => {
            const usdAmount = Math.round((localAmount / (impliedRate as number)) * 100) / 100;
            const description = biller.localAmountsDescriptions?.[String(localAmount)];
            const cleanedDescription = description ? cleanPackageDescription(description) : null;
            const secondaryTokenAmount = tokenTotalFor(usdAmount, tokenPrice, feeBps);
            const active = selectedAmount === usdAmount;
            return (
              <button
                key={localAmount}
                onClick={() => onSelect(usdAmount)}
                className={clsx(
                  "rounded-2xl p-3 flex flex-col items-start gap-1 text-left transition-colors",
                  active ? "bg-vlite-gradient text-white shadow-glow" : "glass-panel-flush"
                )}
              >
                <span className="stat-mono text-base font-bold">{formatLocalAmount(localAmount, localCode as string)}</span>
                <span className={clsx("stat-mono text-[11px]", active ? "text-white/80" : "text-ink-muted")}>
                  {formatTokenAmount(secondaryTokenAmount, token)} {token}
                </span>
                {cleanedDescription && (
                  <span className={clsx("text-[11px] leading-snug", active ? "text-white/90" : "text-ink-muted")}>
                    {cleanedDescription}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div>
          <input
            type="number"
            value={customValue}
            onChange={(e) => handleCustomChange(e.target.value)}
            placeholder={
              biller.minTransactionAmount != null && biller.maxTransactionAmount != null
                ? `${biller.minTransactionAmount} – ${biller.maxTransactionAmount}`
                : "Enter amount (USD)"
            }
            className="w-full stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          />
          {hasLocalPricing && selectedAmount != null && selectedAmount > 0 && (
            <p className="text-[11px] text-ink-muted mt-1">≈ {localPriceFor(selectedAmount)}</p>
          )}
          {(biller.minTransactionAmount != null || biller.maxTransactionAmount != null) && (
            <p className="text-[11px] text-ink-muted mt-1">
              Limits: {biller.minTransactionAmount != null ? localPriceFor(biller.minTransactionAmount) : "—"}
              {" – "}
              {biller.maxTransactionAmount != null ? localPriceFor(biller.maxTransactionAmount) : "—"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
