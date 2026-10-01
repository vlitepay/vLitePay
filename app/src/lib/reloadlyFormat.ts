/**
 * Reloadly operator descriptions often bake the plan name and the local
 * denomination straight into the string, e.g.:
 *   "Talkmore_N100 - 10 Mins - 3days"
 *   "Flexi_N2000 - 40mins + 2.5GB + 5 SMS - 30days"
 * That's redundant once we're already showing the amount as its own price —
 * this strips the "<PlanName>_<CODE><digits> - " prefix (if present) and
 * adds back the spacing telecom copy tends to drop ("30days" -> "30 days").
 * Descriptions that don't match the messy pattern (many operators return
 * clean ones already) pass through unchanged.
 */
export function cleanPackageDescription(description: string): string {
  const withoutPrefix = description.replace(/^(?:[A-Za-z]+_)?[A-Z]{1,4}\d+\s*[-–]\s*/, "");
  return withoutPrefix.replace(/(\d)([A-Za-z])/g, "$1 $2").trim();
}

/** ISO 4217 code -> display symbol, for the countries/currencies vLitePay's top-up flow supports. */
const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: "₦",
  PHP: "₱",
  KES: "KSh",
  GHS: "GH₵",
  USD: "$",
  EUR: "€",
  GBP: "£",
  INR: "₹",
};

export function currencySymbol(code?: string | null): string {
  if (!code) return "";
  return CURRENCY_SYMBOLS[code.toUpperCase()] ?? `${code.toUpperCase()} `;
}

/** Formats a local-currency amount with its symbol, e.g. formatLocalAmount(100, "NGN") -> "₦100". */
export function formatLocalAmount(amount: number, code?: string | null): string {
  const symbol = currencySymbol(code);
  const formatted = amount.toLocaleString(undefined, { maximumFractionDigits: 2 });
  // Symbols we render as a prefix with no gap ("₦100"); ISO-code fallbacks
  // ("KES ") already carry a trailing space from currencySymbol().
  return `${symbol}${formatted}`;
}

/**
 * Reloadly's Utility Payments API (TV/Electricity billers) DOES hand back
 * a per-biller fx.rate, same shape/semantic as the Topups API's
 * ReloadlyOperator.fx.rate (usdAmount * fx.rate = local amount) —
 * confirmed against Reloadly's own Utility Payments docs. No airtime FX
 * endpoint involved — every field checked here comes from this biller's
 * own GET /billers record.
 *
 * Deliberately does NOT fall back to minInternationalTransactionAmount/
 * maxInternationalTransactionAmount: Reloadly's "international" amount
 * for a utility biller isn't reliably USD-denominated (it can be priced
 * in a different currency entirely, e.g. INR, depending on the biller) —
 * treating it as a USD proxy was producing wrong quotes (a real case:
 * ₦3000 coming out to roughly 6.8 USDC instead of the correct amount).
 * Only fx.rate and the literal USD-named minTransactionAmount/
 * maxTransactionAmount pair are trusted for conversion.
 *
 * Shared by components/airtime/BillAmountInput.tsx (display) and
 * app/topup/page.tsx (the on-chain token-amount estimate), so both agree
 * on the same number. Returns null only when the biller genuinely carries
 * neither fx nor a local-vs-USD pair — callers must treat that as "can't
 * safely charge this biller yet" rather than guessing a rate.
 */
export function deriveBillerLocalRate(biller: {
  fx?: { rate: number; currencyCode?: string } | null;
  maxTransactionAmount?: number | null;
  maxLocalTransactionAmount?: number | null;
  minTransactionAmount?: number | null;
  minLocalTransactionAmount?: number | null;
}): number | null {
  if (biller.fx?.rate) return biller.fx.rate;
  if (biller.maxTransactionAmount && biller.maxLocalTransactionAmount) {
    return biller.maxLocalTransactionAmount / biller.maxTransactionAmount;
  }
  if (biller.minTransactionAmount && biller.minLocalTransactionAmount) {
    return biller.minLocalTransactionAmount / biller.minTransactionAmount;
  }
  return null;
}

/**
 * The valid local-currency amount range for a biller, for range-checking
 * the typed amount and for display (BillAmountInput's "Limits:" line).
 * Only the biller's own local min/max — no longer derived from the
 * international pair via `rate`, for the same currency-mismatch reason
 * deriveBillerLocalRate above no longer uses it. Either side is null when
 * the biller doesn't carry local min/max.
 */
export function deriveBillerLocalRange(biller: {
  minLocalTransactionAmount?: number | null;
  maxLocalTransactionAmount?: number | null;
}): { min: number | null; max: number | null } {
  return {
    min: biller.minLocalTransactionAmount ?? null,
    max: biller.maxLocalTransactionAmount ?? null,
  };
}
