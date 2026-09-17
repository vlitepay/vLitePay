/**
 * Mirrors the fields Reloadly returns from GET /operators/countries/{isoCode}
 * (see https://developers.reloadly.com/ — Topups API, "Operators" section).
 * Kept as a hand-written subset since we don't have a generated SDK here.
 */
export interface ReloadlyOperator {
  id: number;
  name: string;
  /** True when this operator entry represents a mobile data bundle SKU rather than plain airtime. */
  data: boolean;
  /** True when the product is a bundled package (data + minutes, etc.) rather than a single top-up. */
  bundle: boolean;
  /** "FIXED" -> pick from fixedAmounts; "RANGE" -> any custom amount between min/max. */
  denominationType: "FIXED" | "RANGE";
  fixedAmounts: number[]; // USD-denominated (since we call the API with useLocalAmount=false)
  minAmount: number | null;
  maxAmount: number | null;
  /** amount (as string) -> human description, e.g. { "5": "1GB - Valid 30 days" }. Present for many data bundles. */
  fixedAmountsDescriptions?: Record<string, string>;
  /** Same denominations as fixedAmounts, but in the destination country's local currency — this is what we show as the primary price. Reloadly leaves this empty for some operators (bundle/combo SKUs especially) even when the operator otherwise supports local pricing — see `fx` below for the fallback. */
  localFixedAmounts?: number[];
  /** Local-currency equivalent of fixedAmountsDescriptions, keyed by the local amount. */
  localFixedAmountsDescriptions?: Record<string, string>;
  localMinAmount?: number | null;
  localMaxAmount?: number | null;
  /** ISO 4217 code for the destination country's local currency, e.g. "NGN". */
  localCurrencyCode?: string | null;
  /** False for operators Reloadly doesn't provide any local-currency pricing for at all — in that case, USD is genuinely the only price available, not a display bug. */
  supportsLocalAmounts?: boolean;
  /** Destination country's currency code — a second, more reliable source for the local currency code than `localCurrencyCode`, present on effectively every operator. */
  destinationCurrencyCode?: string;
  /**
   * Sender-currency-to-local exchange rate, present on nearly every operator
   * response regardless of whether localFixedAmounts/localFixedAmountsDescriptions
   * happen to be populated for that specific SKU. Used as a computed fallback
   * (usdAmount * fx.rate) so local pricing still displays even when Reloadly
   * doesn't hand back pre-computed local denominations.
   */
  fx?: { rate: number; currencyCode: string } | null;
  logoUrls: string[];
  country: { isoName: string; name: string };
}

/**
 * Mirrors the fields Reloadly returns from GET /billers (Utility Payments
 * API, type=TV_BILL_PAYMENT — see https://developers.reloadly.com/utilities-api).
 * This is a DIFFERENT API/audience than ReloadlyOperator above (Topups API)
 * — same client id/secret, different OAuth audience/host (see
 * backend/src/services/reloadlyClient.ts's reloadlyUtilitiesRequest).
 * Kept as a hand-written subset, same as ReloadlyOperator.
 */
export interface ReloadlyBiller {
  id: number;
  name: string;
  serviceType?: string;
  countryCode: string;
  /** Local-currency transaction limits, when Reloadly provides them for this biller. */
  minLocalTransactionAmount?: number | null;
  maxLocalTransactionAmount?: number | null;
  /** USD transaction limits (what this app actually charges, since it calls with useLocalAmount=false). */
  minTransactionAmount?: number | null;
  maxTransactionAmount?: number | null;
  localTransactionCurrencyCode?: string | null;
}
