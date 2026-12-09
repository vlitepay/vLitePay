"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import { Info, ChevronDown } from "lucide-react";
import clsx from "clsx";
import { TokenSymbol, REFERENCE_CURRENCIES, REFERENCE_CURRENCY_REGIONS, ReferenceCurrencyCode } from "@/lib/constants";
import { TokenIcon } from "@/components/TokenIcon";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useP2PStore } from "@/store/useP2PStore";

const STALE_AFTER_MS = 5 * 60 * 1000;

function formatRate(value: number) {
  if (value >= 1000) return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (value >= 1) return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return value.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

/** e.g. 86,300,000 -> "86.3M" — used for cirBTC's NGN-scale value on the tight row; tap the row to see the full figure via formatRate instead. */
function formatCompact(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return formatRate(value);
}

export function GlobalReferenceRateCard() {
  const { rates, loading } = useExchangeRates();

  // One fiat selector, synced with the pair row: this card no longer
  // keeps its own local currency state — it reads/writes
  // useP2PStore.selectedFiat directly, the exact same field
  // CurrencyPairSelector.tsx (the USDC -> fiat pair row above the offer
  // list) already uses, so picking a currency in either place updates both.
  const selectedFiat = useP2PStore((s) => s.selectedFiat);
  const setSelectedFiat = useP2PStore((s) => s.setSelectedFiat);
  const currency = (REFERENCE_CURRENCIES.some((c) => c.code === selectedFiat) ? selectedFiat : "USD") as ReferenceCurrencyCode;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [expanded, setExpanded] = useState<TokenSymbol | null>(null);

  // The card's own outer wrapper below needs overflow-hidden to clip the
  // decorative vlite-halo glow to its rounded corners — which also clips
  // this dropdown once it grows past the card's bottom edge, visually
  // trapping it "inside" the rate rows below instead of floating over
  // them. Portaling to document.body (position: fixed, computed from the
  // trigger's own rect) sidesteps that ancestor clipping entirely — the
  // same fix a position:absolute alone can't provide here, since absolute
  // is still clipped by the nearest overflow-hidden ancestor.
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const [menuRect, setMenuRect] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    function updateRect() {
      const rect = triggerWrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      // Mirrors the original CSS exactly: trigger/dropdown are w-full on
      // mobile (left-0 right-0, i.e. the trigger's own width) and a fixed
      // 18rem (w-72) from the sm breakpoint up.
      const isSmUp = window.matchMedia("(min-width: 640px)").matches;
      setMenuRect({ top: rect.bottom + 8, left: rect.left, width: isSmUp ? 288 : rect.width });
    }
    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [pickerOpen]);

  const selectedMeta = REFERENCE_CURRENCIES.find((c) => c.code === currency) ?? REFERENCE_CURRENCIES[0];

  // Per-leg freshness — the actual bug this card had: USDC/EURC/cirBTC
  // were all shown under one combined "Live" badge even when only one of
  // the two underlying legs (crypto vs fiat) was genuinely fresh, letting
  // a stale leg (e.g. CoinGecko's hardcoded-fallback BTC price, or a
  // leftover EUR rate) get silently multiplied against a fresh one.
  const now = Date.now();
  const fiatFresh = rates.fiatUpdatedAt > 0 && now - rates.fiatUpdatedAt < STALE_AFTER_MS;
  const cryptoFresh = rates.cryptoUpdatedAt > 0 && now - rates.cryptoUpdatedAt < STALE_AFTER_MS;
  const fiatPerUsd = rates.fiat[currency] ?? null; // local units per 1 USD (Frankfurter, base=USD)
  const eurPerUsd = rates.fiat.EUR ?? null; // EUR per 1 USD (Frankfurter). Used to derive EURC, never CoinGecko's euro-coin price

  const liveRows = useMemo(() => {
    return [
      // USDC ~= 1 USD, so USDC/local is just the fiat leg directly — no
      // CoinGecko dependency, no separate "USDC price" to go stale.
      { symbol: "USDC" as TokenSymbol, value: fiatPerUsd, fresh: fiatFresh && fiatPerUsd != null },
      // EURC = USDC/local x live EURUSD, both straight from the SAME
      // Frankfurter response — never a cached/hardcoded EUR rate, and
      // never CoinGecko's own EURC price.
      {
        symbol: "EURC" as TokenSymbol,
        value: fiatPerUsd != null && eurPerUsd ? fiatPerUsd / eurPerUsd : null,
        fresh: fiatFresh && fiatPerUsd != null && !!eurPerUsd,
      },
      // cirBTC = live cirBTC/USD (CoinGecko — Frankfurter has no BTC) x
      // current USDC/local. Needs BOTH legs fresh; if CoinGecko is down,
      // no amount of fresh NGN data makes this row trustworthy.
      {
        symbol: "cirBTC" as TokenSymbol,
        value: fiatPerUsd != null ? rates.crypto.cirBTC * fiatPerUsd : null,
        fresh: fiatFresh && cryptoFresh && fiatPerUsd != null,
      },
    ];
  }, [fiatPerUsd, eurPerUsd, fiatFresh, cryptoFresh, rates.crypto.cirBTC]);

  // Per-row, per-currency "last good" cache — so a row that's gone stale
  // shows its last real value + a Cached badge instead of just vanishing,
  // while a currency that's NEVER had a fresh value for this row shows
  // "—" rather than inventing one. Never live AND cached at once.
  const lastGoodRef = useRef<Record<string, number>>({});
  useEffect(() => {
    for (const row of liveRows) {
      if (row.fresh && row.value != null) {
        lastGoodRef.current[`${row.symbol}:${currency}`] = row.value;
      }
    }
  });

  const rows = liveRows.map((row) => {
    if (row.fresh && row.value != null) {
      return { symbol: row.symbol, displayValue: row.value, cached: false };
    }
    const last = lastGoodRef.current[`${row.symbol}:${currency}`];
    return { symbol: row.symbol, displayValue: last ?? null, cached: last != null };
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="glass-panel relative overflow-hidden p-3.5"
    >
      <div className="vlite-halo -top-20 -right-16 h-48 w-48 rounded-full" aria-hidden />

      {/* Header */}
      <div className="relative flex items-center gap-2 mb-2">
        <h2 className="font-display font-semibold text-sm sm:text-base">Global Reference Rate</h2>
        <span className="pill bg-vlite-gold/15 text-vlite-gold text-[10px] font-semibold uppercase tracking-wide">Reference</span>
      </div>

      {/* Currency picker */}
      <div ref={triggerWrapRef} className="relative mb-2.5">
        <button
          onClick={() => setPickerOpen((v) => !v)}
          className="glass-panel-flush rounded-xl px-3 py-2 flex items-center gap-2 text-sm font-medium w-full sm:w-auto"
        >
          <span>{selectedMeta.flag}</span>
          <span>{selectedMeta.code}</span>
          <span className="text-ink-muted font-normal hidden sm:inline">· {selectedMeta.label}</span>
          <ChevronDown size={13} className={clsx("ml-auto sm:ml-1 text-ink-muted transition-transform", pickerOpen && "rotate-180")} />
        </button>

        {pickerOpen &&
          menuRect &&
          createPortal(
            <AnimatePresence>
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.12 }}
                style={{ position: "fixed", top: menuRect.top, left: menuRect.left, width: menuRect.width }}
                className="glass-panel p-3 z-30 max-h-72 overflow-y-auto"
              >
                {Object.entries(REFERENCE_CURRENCY_REGIONS).map(([region, codes]) => (
                  <div key={region} className="mb-2 last:mb-0">
                    <p className="text-[10px] uppercase tracking-wide text-ink-muted px-2 mb-1">{region}</p>
                    <div className="grid grid-cols-2 gap-1">
                      {codes.map((code) => {
                        const meta = REFERENCE_CURRENCIES.find((c) => c.code === code)!;
                        return (
                          <button
                            key={code}
                            onClick={() => {
                              setSelectedFiat(code);
                              setPickerOpen(false);
                            }}
                            className={clsx(
                              "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-left transition",
                              code === currency ? "bg-vlite-navy-light text-white" : "hover:bg-white/60 dark:hover:bg-white/10"
                            )}
                          >
                            <span>{meta.flag}</span>
                            <span className="font-medium">{meta.code}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </motion.div>
            </AnimatePresence>,
            document.body
          )}
      </div>

      {/* Rate rows — tight list, not tiles. Per-row Live/Cached, never both. */}
      <div className="relative divide-y divide-white/15 dark:divide-white/5 rounded-xl bg-white/30 dark:bg-white/5 px-3">
        {rows.map(({ symbol, displayValue, cached }) => {
          const isExpanded = expanded === symbol;
          const showCompact = symbol === "cirBTC" && displayValue != null && displayValue >= 1_000_000 && !isExpanded;
          return (
            <button
              key={symbol}
              type="button"
              onClick={() => setExpanded((cur) => (cur === symbol ? null : symbol))}
              className="w-full flex items-center justify-between gap-2 py-2.5 text-left"
            >
              <span className="flex items-center gap-2 min-w-0">
                <TokenIcon symbol={symbol} size={20} />
                <span className="text-xs text-ink-muted shrink-0">1 {symbol} ≈</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span className={clsx("stat-mono font-semibold text-sm", loading && "opacity-50")}>
                  {displayValue != null ? (showCompact ? formatCompact(displayValue) : formatRate(displayValue)) : "-"}
                  <span className="text-xs font-medium text-ink-muted ml-1">{currency}</span>
                </span>
                {displayValue != null &&
                  (cached ? (
                    <span className="text-[10px] font-semibold text-ink-muted bg-white/40 dark:bg-white/10 rounded-full px-1.5 py-0.5">
                      Cached
                    </span>
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-success shrink-0" aria-label="Live" />
                  ))}
              </span>
            </button>
          );
        })}
      </div>

      {/* Footer: timestamp + one-line disclaimer — no provider names */}
      <div className="relative mt-2.5 pt-2.5 border-t border-white/15 dark:border-white/5 space-y-1.5">
        <p className="text-[11px] text-ink-muted">
          {rates.lastUpdated > 0 ? `Updated ${formatDistanceToNow(rates.lastUpdated, { addSuffix: true })}` : "Using cached reference rates"}
        </p>
        <p className="flex items-start gap-1.5 text-[11px] text-ink-muted">
          <Info size={12} className="shrink-0 mt-0.5" />
          Merchants set their own rates. This is a reference, not a trading price.
        </p>
      </div>
    </motion.div>
  );
}
