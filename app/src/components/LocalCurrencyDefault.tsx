"use client";

import { useEffect } from "react";
import { detectLocalFiat } from "@/lib/preferredFiat";
import { useDisplayCurrencyStore } from "@/store/useDisplayCurrencyStore";

/**
 * Renders nothing. On first run it sets the display currency to the person's local one (from the device language region, then
 * time zone) so balances read in NGN, KES, PHP and so on from the start. It runs once per device and never overrides a currency the
 * person picked; the display falls back to USD on its own when no live rate exists for it.
 */
export function LocalCurrencyDefault() {
  const applyDetected = useDisplayCurrencyStore((s) => s.applyDetected);
  useEffect(() => {
    applyDetected(detectLocalFiat());
  }, [applyDetected]);
  return null;
}
