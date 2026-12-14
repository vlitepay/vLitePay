"use client";

import { useState } from "react";
import clsx from "clsx";
import { ReloadlyOperator } from "@/lib/types/reloadly";
import { cleanPackageDescription, formatLocalAmount } from "@/lib/reloadlyFormat";
import { formatTokenAmount } from "@/lib/utils";
import { TokenSymbol } from "@/lib/constants";

/** Fee-inclusive token amount the user actually pays for a given USD-denominated package price. */
function tokenTotalFor(usdAmount: number, tokenPrice: number, feeBps: number): number {
  if (tokenPrice <= 0) return 0;
  const withFee = usdAmount * (1 + feeBps / 10_000);
  return withFee / tokenPrice;
}

export function PackageGrid({
  operator,
  selectedAmount,
  onSelect,
  token,
  tokenPrice,
  feeBps,
}: {
  operator: ReloadlyOperator | null;
  selectedAmount: number | null;
  onSelect: (amount: number | null) => void;
  /** Stablecoin the user is paying with, and its live USD price + the platform fee — used to show what each package actually costs in that token. */
  token: TokenSymbol;
  tokenPrice: number;
  feeBps: number;
}) {
  // Local text state for the RANGE custom-amount input, so partial input
  // like "10." can be typed without snapping back to "10" every keystroke.
  // Parent remounts this component (key={operator.id} in topup/page.tsx)
  // whenever the operator changes, which resets this back to "" for free.
  const [customValue, setCustomValue] = useState("");

  if (!operator) {
    return <p className="text-xs text-ink-muted">Select a network operator to see available packages.</p>;
  }

  const supportsCustomAmount = operator.denominationType === "RANGE";
  const hasFixedPackages = operator.denominationType === "FIXED" && operator.fixedAmounts?.length > 0;

  // A currency code to display local prices in, from whichever field Reloadly
  // actually populated for this operator — localCurrencyCode isn't always
  // present, but fx.currencyCode / destinationCurrencyCode reliably are.
  const localCode = operator.localCurrencyCode ?? operator.fx?.currencyCode ?? operator.destinationCurrencyCode ?? null;

  // `supportsLocalAmounts === false` means Reloadly genuinely has no local
  // pricing for this operator at all — USD is the only real price available,
  // not a bug. Anything else (true, or the field simply being absent) means
  // local pricing should be attempted.
  const hasLocalPricing = operator.supportsLocalAmounts !== false && !!localCode;

  /**
   * Reloadly sometimes leaves `localFixedAmounts`/`localMinAmount`/
   * `localMaxAmount` empty for a given operator even though it otherwise
   * supports local pricing — bundle/combo SKUs especially. When that
   * happens, `preComputed` here is null/undefined, so this falls back to
   * computing the local price from the operator's own `fx.rate` (present on
   * effectively every operator response) instead of just giving up and
   * showing USD — that fallback gap was why local currency wasn't showing
   * for some Nigerian operators despite NGN pricing genuinely being
   * available for them.
   */
  function localPriceFor(usdAmount: number, preComputed?: number | null): string {
    if (!hasLocalPricing) return `$${usdAmount}`;
    const localAmount = preComputed ?? (operator?.fx?.rate ? usdAmount * operator.fx.rate : null);
    return localAmount != null ? formatLocalAmount(localAmount, localCode as string) : `$${usdAmount}`;
  }

  // RANGE operators with local pricing: the user types LOCAL currency (naira). The parent still works in USD (the
  // purchase is sent as USD, unchanged), so the typed amount is converted here with the operator's own rate.
  const localPerUsd =
    operator.fx?.rate ?? (operator.localMaxAmount && operator.maxAmount ? operator.localMaxAmount / operator.maxAmount : null);
  const localEntry = supportsCustomAmount && hasLocalPricing && !!localPerUsd && localPerUsd > 0;
  const localMin = operator.localMinAmount ?? (operator.minAmount != null && localPerUsd ? operator.minAmount * localPerUsd : null);
  const localMax = operator.localMaxAmount ?? (operator.maxAmount != null && localPerUsd ? operator.maxAmount * localPerUsd : null);
  const typedLocal = Number(customValue);
  const outOfLimits =
    localEntry && typedLocal > 0 && ((localMin != null && typedLocal < localMin) || (localMax != null && typedLocal > localMax));

  function handleCustomChange(v: string) {
    setCustomValue(v);
    const num = Number(v);
    if (!localEntry) {
      onSelect(num > 0 ? num : null);
      return;
    }
    // Outside the operator's local limits there is no valid amount yet.
    if (!(num > 0) || (localMin != null && num < localMin) || (localMax != null && num > localMax)) {
      onSelect(null);
      return;
    }
    let usd = Math.round((num / (localPerUsd as number)) * 100) / 100;
    if (operator?.minAmount != null) usd = Math.max(usd, operator.minAmount);
    if (operator?.maxAmount != null) usd = Math.min(usd, operator.maxAmount);
    onSelect(usd > 0 ? usd : null);
  }

  return (
    <div className="space-y-2.5">
      {hasFixedPackages && (
        <div className="grid grid-cols-2 gap-2">
          {operator.fixedAmounts.map((usdAmount, i) => {
            const localAmount = operator.localFixedAmounts?.[i];
            const rawDescription =
              operator.fixedAmountsDescriptions?.[String(usdAmount)] ??
              (localAmount != null ? operator.localFixedAmountsDescriptions?.[String(localAmount)] : undefined);
            const description = rawDescription ? cleanPackageDescription(rawDescription) : null;

            const primaryPrice = localPriceFor(usdAmount, localAmount);
            const secondaryTokenAmount = tokenTotalFor(usdAmount, tokenPrice, feeBps);

            const active = selectedAmount === usdAmount;
            return (
              <button
                key={usdAmount}
                onClick={() => onSelect(usdAmount)}
                className={clsx(
                  "rounded-2xl p-3 flex flex-col items-start gap-1 text-left transition-colors",
                  active
                    ? "bg-vlite-navy-light text-white shadow-sm"
                    : "bg-white/40 dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/10 hover:bg-white/55 dark:hover:bg-white/[0.07]"
                )}
              >
                <span className="stat-mono text-base font-bold">{primaryPrice}</span>
                <span className={clsx("stat-mono text-[11px]", active ? "text-white/80" : "text-ink-muted")}>
                  {formatTokenAmount(secondaryTokenAmount, token)} {token}
                </span>
                {description && (
                  <span className={clsx("text-[11px] leading-snug", active ? "text-white/90" : "text-ink-muted")}>
                    {description}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {!hasFixedPackages && !supportsCustomAmount && (
        <p className="text-xs text-ink-muted">No packages available for this operator right now.</p>
      )}

      {supportsCustomAmount ? (
        <div>
          <input
            type="number"
            value={customValue}
            onChange={(e) => handleCustomChange(e.target.value)}
            placeholder={
              localEntry
                ? localMin != null && localMax != null
                  ? `${formatLocalAmount(localMin, localCode)} to ${formatLocalAmount(localMax, localCode)}`
                  : "Enter amount"
                : operator.minAmount && operator.maxAmount
                  ? `${operator.minAmount} to ${operator.maxAmount}`
                  : "Enter amount"
            }
            className="w-full stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          />
          {(operator.minAmount || operator.maxAmount) && (
            <p className="text-[11px] text-ink-muted mt-1">
              Limits: {localPriceFor(operator.minAmount ?? 0, operator.localMinAmount)}
              {" to "}
              {operator.maxAmount != null ? localPriceFor(operator.maxAmount, operator.localMaxAmount) : "-"}
            </p>
          )}
          {outOfLimits && (
            <p className="text-[11px] text-danger mt-1">
              Enter an amount between {localMin != null ? formatLocalAmount(localMin, localCode) : "-"} and{" "}
              {localMax != null ? formatLocalAmount(localMax, localCode) : "-"}.
            </p>
          )}
          {/* The USDC (or EURC) the purchase will debit, fee included — shown under the field, never inside it. */}
          {localEntry && selectedAmount != null && selectedAmount > 0 && (
            <p className="text-[11px] text-ink-muted mt-1 stat-mono">
              You pay about {formatTokenAmount(tokenTotalFor(selectedAmount, tokenPrice, feeBps), token)} {token}
            </p>
          )}
        </div>
      ) : (
        hasFixedPackages && <p className="text-[11px] text-ink-muted px-1">Custom amount not available for this operator</p>
      )}
    </div>
  );
}
