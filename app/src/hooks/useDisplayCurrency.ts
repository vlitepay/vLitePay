"use client";

import { useCallback } from "react";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useDisplayCurrencyStore } from "@/store/useDisplayCurrencyStore";

/** `valueUsd` shown in `currency`, e.g. USD -> "$1,587.35", NGN -> "₦2,148,611.48". Falls back to plain USD if the code can't be formatted. */
function formatMoney(valueUsd: number, currency: string, fiatPerUsd: number) {
  try {
    return (valueUsd * fiatPerUsd).toLocaleString("en-US", { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 2 });
  } catch {
    return valueUsd.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
  }
}

/**
 * The Home screen's display currency — one source for the portfolio total AND the asset rows, so they can never disagree.
 * Display only (on-chain assets stay USDC / EURC / cirBTC). The person's preferred currency is used when a real, live
 * (non-fallback) rate for it exists; otherwise everything stays in USD. Never a guessed rate.
 */
export function useDisplayCurrency() {
  const preferred = useDisplayCurrencyStore((s) => s.currency);
  const { rates } = useExchangeRates();
  const liveRate = rates.fiatSource !== "fallback" ? rates.fiat[preferred] : undefined;
  const currency = preferred !== "USD" && liveRate && liveRate > 0 ? preferred : "USD";
  const rate = currency === "USD" ? 1 : (liveRate as number);
  const format = useCallback((valueUsd: number) => formatMoney(valueUsd, currency, rate), [currency, rate]);
  return { preferred, currency, rate, format };
}
