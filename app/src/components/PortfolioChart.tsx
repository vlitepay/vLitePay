"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AreaChart, Area, ResponsiveContainer, XAxis, Tooltip } from "recharts";
import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import { ArrowDownRight, ArrowDownUp, ArrowUpRight, Banknote, Check, ChevronDown, CreditCard, Eye, EyeOff, HandCoins, Plus, QrCode, Repeat, Send, Sparkles } from "lucide-react";
import { HomeActionSheet, type SheetTile } from "@/components/HomeActionSheet";
import { BuyWithCardSheet } from "@/components/transfer/BuyWithCardSheet";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";
import { AnimatedAmount } from "@/components/AnimatedAmount";
import { QuickActions, type QuickAction } from "@/components/QuickActions";
import { useP2PStore } from "@/store/useP2PStore";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { FIAT_CURRENCIES, TOKENS, TokenSymbol } from "@/lib/constants";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useDisplayCurrencyStore } from "@/store/useDisplayCurrencyStore";

interface PortfolioChartProps {
  totalUsd: number;
  balances: Record<TokenSymbol, number>;
  prices: Record<TokenSymbol, number>;
  /** Withdrawable Earn USDC position, in USD (same price as spot USDC) — omitted/0 shows no Earn slice at all. */
  earnUsdc?: number;
  /** Real whole-percentage APY of the Earn vault (e.g. 1.4 for 1.4%) — omitted/undefined shows the pill without a rate, never a guessed one. */
  earnApy?: number;
  history: { "7d": { timestamp: number; valueUsd: number }[]; "30d": { timestamp: number; valueUsd: number }[] };
  hidden: boolean;
  onToggleHidden: () => void;
  /** Bumped by Home when a "Send again" contact is tapped: opens the Send sheet (recipient already stored in useSendPrefillStore). */
  sendRequest?: number;
}

function CustomTooltip({ active, payload, format }: any) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="glass-panel px-3 py-2 text-xs">
      <div className="text-ink-muted">{new Date(point.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</div>
      <div className="stat-mono font-semibold">{format(point.valueUsd)}</div>
    </div>
  );
}

export function PortfolioChart({ totalUsd, balances, prices, earnUsdc = 0, earnApy, history, hidden, onToggleHidden, sendRequest = 0 }: PortfolioChartProps) {
  const router = useRouter();
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const currencyRef = useRef<HTMLDivElement>(null);
  // Close the currency list on any tap/click outside it (the card is transformed by its animation, so a fixed full-screen backdrop would not cover the page).
  useEffect(() => {
    if (!currencyOpen) return;
    const onDown = (e: PointerEvent) => {
      if (currencyRef.current && !currencyRef.current.contains(e.target as Node)) setCurrencyOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [currencyOpen]);
  const setPreferredCurrency = useDisplayCurrencyStore((s) => s.setCurrency);
  // Display only; same currency/rate source as the asset rows below (hooks/useDisplayCurrency.ts).
  const { preferred: preferredCurrency, currency: displayCurrency, format: formatDisplay } = useDisplayCurrency();
  const [addOpen, setAddOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  // Deposit / Send / Swap / Earn open the same Transfer sheets the Transfer page uses (no navigation), like Buy with card does.
  const [transferKind, setTransferKind] = useState<TransferSheetKind | null>(null);

  // A tapped "Send again" contact on Home opens Send (the recipient is already in useSendPrefillStore).
  useEffect(() => {
    if (sendRequest > 0) setTransferKind("send");
  }, [sendRequest]);

  // Only a tile navigates — the Add funds action just opens the sheet.
  const addTiles: SheetTile[] = [
    { label: "Deposit", icon: QrCode, image: "/icons/transfer/deposit.webp", tint: "text-violet-400", onSelect: () => setTransferKind("deposit") },
    {
      label: "P2P Buy",
      icon: Repeat,
      image: "/icons/transfer/p2p.webp",
      gradient: true,
      href: "/p2p",
      // Land on the Buy side of the existing P2P list.
      onSelect: () => useP2PStore.getState().setTab("buy"),
    },
    // Same shared on-ramp sheet as Transfer → Deposit (sandbox).
    { label: "Buy with card", icon: CreditCard, image: "/icons/transfer/buy-card.webp", tint: "text-vlite-purple", fullWidth: true, onSelect: () => setBuyOpen(true) },
  ];

  const actions: QuickAction[] = [
    { key: "add", label: "Add funds", icon: Plus, onClick: () => setAddOpen(true), tourKey: "add-funds", primary: true },
    {
      key: "send",
      label: "Send",
      icon: Send,
      // A plain Send from the action row starts with an empty recipient.
      onClick: () => {
        useSendPrefillStore.getState().setRecipient(null);
        setTransferKind("send");
      },
      tourKey: "transfer-funds",
    },
    { key: "request", label: "Request", icon: HandCoins, onClick: () => setTransferKind("request") },
    { key: "swap", label: "Swap", icon: ArrowDownUp, onClick: () => setTransferKind("swap") },
    {
      key: "cashout",
      label: "Cash out",
      icon: Banknote,
      onClick: () => {
        // Land on the Sell side of the existing P2P list.
        useP2PStore.getState().setTab("sell");
        router.push("/p2p");
      },
    },
  ];

  const allocation = useMemo(
    () =>
      (Object.keys(TOKENS) as TokenSymbol[])
        .map((symbol) => ({ symbol, usdValue: balances[symbol] * prices[symbol], color: TOKENS[symbol].color }))
        .filter((a) => a.usdValue > 0),
    [balances, prices]
  );
  const allocationTotal = allocation.reduce((s, a) => s + a.usdValue, 0);

  const data = history["7d"];
  const hasEarn = earnUsdc > 0;

  // Real change over the stored 7-day snapshots. Home pads a flat two-point line until snapshots accumulate, so a series of
  // 2 points or fewer is "no history yet": no pill and no chart rather than an invented trend.
  const hasTrend = data.length > 2;
  const first = data[0]?.valueUsd ?? 0;
  const last = data[data.length - 1]?.valueUsd ?? 0;
  const changePct = hasTrend && first > 0 ? ((last - first) / first) * 100 : null;
  const up = (changePct ?? 0) >= 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="glass-panel rounded-[2rem] relative overflow-hidden p-5 md:p-6"
    >
      <div className="portfolio-wash absolute inset-0" aria-hidden />
      <div
        className="portfolio-halo pointer-events-none absolute -top-16 -left-14 h-40 w-40 rounded-full blur-2xl animate-pulse-glow motion-reduce:animate-none"
        aria-hidden
      />

      {/* Top row: label + privacy toggle on the left, display currency + Earn on the right. */}
      <div className="relative flex items-center justify-between gap-3">
        <p className="text-sm text-ink-muted flex items-center gap-1.5">
          Total balance
          <button
            onClick={onToggleHidden}
            aria-label={hidden ? "Show portfolio value" : "Hide portfolio value"}
            className="h-8 w-8 -m-2 flex items-center justify-center text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors"
          >
            {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </p>

        <div className="flex items-center gap-2">
          <div className="relative" ref={currencyRef}>
            <button
              type="button"
              onClick={() => setCurrencyOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={currencyOpen}
              aria-label="Display currency"
              className="flex items-center gap-1 glass-panel-flush rounded-full px-3 h-8 text-xs font-semibold"
            >
              {displayCurrency}
              <ChevronDown size={12} className={clsx("transition-transform", currencyOpen && "rotate-180")} />
            </button>
            <AnimatePresence>
              {currencyOpen && (
                <motion.ul
                  role="listbox"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-full mt-1.5 z-30 w-52 max-h-48 overflow-y-auto menu-panel p-1"
                >
                  {FIAT_CURRENCIES.map((f) => (
                    <li key={f.code} role="option" aria-selected={preferredCurrency === f.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setPreferredCurrency(f.code);
                          setCurrencyOpen(false);
                        }}
                        className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-sm hover:bg-white/40 dark:hover:bg-white/5"
                      >
                        <span aria-hidden>{f.flag}</span>
                        <span className="font-semibold">{f.code}</span>
                        <span className="text-xs text-ink-muted truncate">{f.label}</span>
                        {preferredCurrency === f.code && <Check size={14} className="ml-auto shrink-0 text-vlite-cyan" />}
                      </button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
          {/* Opens the same Earn sheet Transfer uses, right here on Home (no navigation). */}
          <button
            type="button"
            data-tour="earn"
            onClick={() => setTransferKind("earn")}
            className="flex items-center gap-1 rounded-full bg-vlite-navy-light px-3 h-8 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Sparkles size={12} aria-hidden />
            Earn{hasEarn && earnApy !== undefined ? <span className="stat-mono ml-0.5">{earnApy.toFixed(1)}%</span> : null}
          </button>
        </div>
      </div>

      {/* Hero amount */}
      <div className="relative mt-3">
        <p className="stat-mono text-[2.5rem] leading-none md:text-5xl font-bold tracking-[-0.03em] text-balance">
          {hidden ? "••••••" : <AnimatedAmount value={totalUsd} format={formatDisplay} />}
        </p>
        {changePct !== null && !hidden && Math.abs(changePct) >= 0.01 && (
          <p
            className={clsx(
              "mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold stat-mono",
              up ? "bg-success/15 text-success" : "bg-danger/15 text-danger"
            )}
          >
            {up ? <ArrowUpRight size={13} aria-hidden /> : <ArrowDownRight size={13} aria-hidden />}
            {Math.abs(changePct).toFixed(2)}%
            <span className="font-medium text-ink-muted">7d</span>
          </p>
        )}
      </div>

      {/* Sparkline: only when real snapshots exist. */}
      {hasTrend && (
        <div className={clsx("relative h-16 mt-3 -mx-2 transition-[filter] duration-200", hidden && "blur-md select-none")}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 6, right: 8, left: 8, bottom: 0 }}>
              <defs>
                <linearGradient id="vlitePayAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#22D3EE" stopOpacity={0.3} />
                  <stop offset="100%" stopColor="#7C3AED" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <XAxis dataKey="timestamp" hide />
              {!hidden && <Tooltip content={<CustomTooltip format={formatDisplay} />} />}
              <Area
                type="monotone"
                dataKey="valueUsd"
                stroke="#6366F1"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="url(#vlitePayAreaFill)"
                animationDuration={700}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Allocation: one thin segmented bar + legend. */}
      <div className={clsx("relative", allocation.length > 0 || !hasEarn ? "mt-4" : "mt-0", hidden && "blur-md select-none")}>
        {/* The mix only matters with two or more assets, so a single-asset wallet stays clean. */}
        {allocation.length > 1 && (
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/10" role="img" aria-label="Portfolio allocation">
            {allocation.map((a) => (
              <div key={a.symbol} style={{ width: `${(a.usdValue / allocationTotal) * 100}%`, backgroundColor: a.color }} />
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
          {allocation.length > 1 && allocation.map((a) => {
            const pct = totalUsd > 0 ? (a.usdValue / totalUsd) * 100 : 0;
            return (
              <span key={a.symbol} className="flex items-center gap-1.5 text-xs">
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: a.color }} />
                <span className="text-ink-muted">{a.symbol}</span>
                <span className="stat-mono font-semibold">{pct.toFixed(1)}%</span>
              </span>
            );
          })}
          {allocation.length === 0 && !hasEarn && <p className="text-xs text-ink-muted">No balances yet. Tap Add funds to get started.</p>}
        </div>
      </div>

      <QuickActions actions={actions} />

      <HomeActionSheet open={addOpen} title="Add funds" tiles={addTiles} onClose={() => setAddOpen(false)} />
      <BuyWithCardSheet open={buyOpen} onClose={() => setBuyOpen(false)} />
      <TransferSheet kind={transferKind} onClose={() => setTransferKind(null)} />
    </motion.div>
  );
}
