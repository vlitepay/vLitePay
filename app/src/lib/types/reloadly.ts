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
  /**
   * Reloadly's real field names for this biller's non-local-currency
   * limits (confirmed against Reloadly's own Utility Payments API docs) —
   * they call it "international", not "USD", separately from the
   * minTransactionAmount/maxTransactionAmount pair above. Kept here for
   * type fidelity with what Reloadly actually returns, but deliberately
   * NOT used by deriveBillerLocalRate/deriveBillerLocalRange in
   * lib/reloadlyFormat.ts — "international" isn't reliably USD-denominated
   * for a utility biller (it can be a different currency entirely, e.g.
   * INR), so treating it as a USD proxy was producing wrong quotes.
   */
  minInternationalTransactionAmount?: number | null;
  maxInternationalTransactionAmount?: number | null;
  internationalTransactionCurrencyCode?: string | null;
  /**
   * Sender-currency-to-local exchange rate — same shape/semantic as
   * ReloadlyOperator.fx above (usdAmount * fx.rate = local amount).
   * Present on many utility billers even when no min/max pair is
   * populated at all; see deriveBillerLocalRate in lib/reloadlyFormat.ts.
   */
  fx?: { rate: number; currencyCode?: string } | null;
  localTransactionCurrencyCode?: string | null;
  /** Biller/company logo, when Reloadly provides one — same idea as ReloadlyOperator.logoUrls above, but Utility Payments only ever gives a single image, not an array. */
  logoUrl?: string | null;
  /**
   * Local-currency fixed package tiers (e.g. TV subscription bundles),
   * when this biller sells fixed-price packages rather than an arbitrary
   * top-up amount — same idea as ReloadlyOperator.localFixedAmounts above.
   * Billers don't carry a separate FIXED/RANGE type field the way
   * operators do, so this is treated as the signal instead: present and
   * non-empty means fixed packages, absent/empty means a free amount
   * within minTransactionAmount/maxTransactionAmount.
   */
  localAmounts?: number[];
  /** amount (as string, in local currency) -> human package description, same shape as ReloadlyOperator.localFixedAmountsDescriptions. */
  localAmountsDescriptions?: Record<string, string>;
  /**
   * Reloadly's own provider-side fee for paying this biller, in
   * localTransactionCurrencyCode — separate from and in addition to this
   * app's platform fee (airtimeFeeBps). 0 or absent for the vast majority
   * of billers.
   */
  localTransactionFee?: number | null;
}
