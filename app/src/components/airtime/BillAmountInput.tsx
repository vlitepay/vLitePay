"use client";

import { useState } from "react";
import clsx from "clsx";
import { ReloadlyBiller } from "@/lib/types/reloadly";
import { cleanPackageDescription, formatLocalAmount, deriveBillerLocalRange } from "@/lib/reloadlyFormat";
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
 * (Airtime/Data) — with one important difference from the previous
 * version of this component: `selectedAmount`/`onSelect` are now in the
 * biller's own LOCAL currency (localTransactionCurrencyCode), not USD.
 * Reloadly's /pay endpoint for Utility Payments requires
 * useLocalAmount:true with a local-currency amount — sending USD (the old
 * behavior) was being rejected AFTER the on-chain charge already
 * succeeded. USDC/EURC is now only ever shown here as a derived "≈"
 * helper, never sent anywhere.
 */
export function BillAmountInput({
  biller,
  rate,
  selectedAmount,
  onSelect,
  token,
  tokenPrice,
  feeBps,
}: {
  biller: ReloadlyBiller | null;
  /** Local-currency -> USD rate, computed by the parent via deriveLocalCurrencyToUsdRate (Frankfurter-based — see lib/reloadlyFormat.ts) so this preview always matches the actual charge. Not derived internally here anymore. */
  rate: number | null;
  /** Local-currency amount (biller.localTransactionCurrencyCode), not USD. */
  selectedAmount: number | null;
  onSelect: (localAmount: number | null) => void;
  /** Stablecoin the user is paying with, and its live USD price + the platform fee — used only for the "≈" token-equivalent preview here. */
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
  const range = deriveBillerLocalRange(biller);

  function tokenEquivalentFor(localAmount: number): number {
    if (!rate) return 0;
    return tokenTotalFor(localAmount / rate, tokenPrice, feeBps);
  }

  const fixedLocalAmounts = biller.localAmounts ?? [];
  const hasFixedPackages = fixedLocalAmounts.length > 0;

  function handleCustomChange(v: string) {
    setCustomValue(v);
    const num = Number(v);
    onSelect(num > 0 ? num : null);
  }

  return (
    <div className="space-y-2.5">
      {!rate && (
        <p className="text-xs text-danger">Pricing isn't available for this biller yet — try another biller.</p>
      )}

      {hasFixedPackages ? (
        <div className="grid grid-cols-2 gap-2">
          {fixedLocalAmounts.map((localAmount) => {
            const description = biller.localAmountsDescriptions?.[String(localAmount)];
            const cleanedDescription = description ? cleanPackageDescription(description) : null;
            const secondaryTokenAmount = tokenEquivalentFor(localAmount);
            const active = selectedAmount === localAmount;
            return (
              <button
                key={localAmount}
                onClick={() => onSelect(localAmount)}
                disabled={!rate}
                className={clsx(
                  "rounded-2xl p-3 flex flex-col items-start gap-1 text-left transition-colors disabled:opacity-50",
                  active ? "bg-vlite-navy-light text-white" : "glass-panel-flush"
                )}
              >
                <span className="stat-mono text-base font-bold">{formatLocalAmount(localAmount, localCode)}</span>
                <span className={clsx("stat-mono text-[11px]", active ? "text-white/80" : "text-ink-muted")}>
                  ≈ {formatTokenAmount(secondaryTokenAmount, token)} {token}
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
          <label className="text-xs text-ink-muted mb-1 block">Amount{localCode ? ` (${localCode})` : ""}</label>
          <input
            type="number"
            value={customValue}
            onChange={(e) => handleCustomChange(e.target.value)}
            disabled={!rate}
            placeholder={
              range.min != null && range.max != null
                ? `${formatLocalAmount(range.min, localCode)} – ${formatLocalAmount(range.max, localCode)}`
                : localCode
                  ? `Enter amount (${localCode})`
                  : "Enter amount"
            }
            className="w-full stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan disabled:opacity-50"
          />
          {rate && selectedAmount != null && selectedAmount > 0 && (
            <p className="text-[11px] text-ink-muted mt-1">
              ≈ {formatTokenAmount(tokenEquivalentFor(selectedAmount), token)} {token}
            </p>
          )}
          {(range.min != null || range.max != null) && (
            <p className="text-[11px] text-ink-muted mt-1">
              Limits: {range.min != null ? formatLocalAmount(range.min, localCode) : "—"}
              {" – "}
              {range.max != null ? formatLocalAmount(range.max, localCode) : "—"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
