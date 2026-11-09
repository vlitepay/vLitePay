"use client";

import { useMemo, useState } from "react";
import { AreaChart, Area, ResponsiveContainer, XAxis, Tooltip } from "recharts";
import { motion } from "framer-motion";
import clsx from "clsx";
import { ArrowDownUp, CreditCard, Eye, EyeOff, QrCode, Repeat, Send } from "lucide-react";
import { HomeActionSheet, type SheetTile } from "@/components/HomeActionSheet";
import { BuyWithCardSheet } from "@/components/transfer/BuyWithCardSheet";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";
import { useP2PStore } from "@/store/useP2PStore";
import { TOKENS, TokenSymbol } from "@/lib/constants";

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
}

function formatUsd(v: number) {
  return v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

function CustomTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="glass-panel px-3 py-2 text-xs">
      <div className="text-ink-muted">{new Date(point.timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</div>
      <div className="stat-mono font-semibold">{formatUsd(point.valueUsd)}</div>
    </div>
  );
}

export function PortfolioChart({ totalUsd, balances, prices, earnUsdc = 0, earnApy, history, hidden, onToggleHidden }: PortfolioChartProps) {
  const [range, setRange] = useState<"7d" | "30d">("7d");
  const [sheet, setSheet] = useState<"add" | "transfer" | null>(null);
  const [buyOpen, setBuyOpen] = useState(false);
  // Deposit / Send / Swap open the same Transfer sheets the Transfer page uses (no navigation), like Buy with card does.
  const [transferKind, setTransferKind] = useState<TransferSheetKind | null>(null);

  // Only a tile navigates — the two card buttons just open a sheet.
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
  const transferTiles: SheetTile[] = [
    { label: "Send", icon: Send, image: "/icons/transfer/send.webp", tint: "text-vlite-purple", onSelect: () => setTransferKind("send") },
    { label: "Swap", icon: ArrowDownUp, image: "/icons/transfer/swap.webp", tint: "text-vlite-purple", onSelect: () => setTransferKind("swap") },
    {
      label: "P2P Sell",
      icon: Repeat,
      image: "/icons/transfer/p2p.webp",
      gradient: true,
      fullWidth: true,
      href: "/p2p",
      // Land on the Sell side of the existing P2P list.
      onSelect: () => useP2PStore.getState().setTab("sell"),
    },
  ];

  const allocation = useMemo(() => {
    const slices: { symbol: string; usdValue: number; color: string }[] = (Object.keys(TOKENS) as TokenSymbol[])
      .map((symbol) => ({ symbol, usdValue: balances[symbol] * prices[symbol], color: TOKENS[symbol].color }))
      .filter((a) => a.usdValue > 0);
    // Earn is deliberately not a legend entry — it has its own pill on the card.
    return slices;
  }, [balances, prices]);

  const data = history[range];
  // A flat fallback line (used when there isn't enough real history yet —
  // see app/page.tsx) has an identical first and last value, which reads as
  // "flat", not "down" — treated as its own neutral state below rather than
  // defaulting to red the way a plain boolean comparison used to.
  const first = data[0]?.valueUsd ?? totalUsd;
  const last = data[data.length - 1]?.valueUsd ?? totalUsd;
  const changeUsd = last - first;
  const trend: "up" | "down" | "flat" = Math.abs(changeUsd) < 0.005 ? "flat" : changeUsd > 0 ? "up" : "down";
  // Real percent only: change over the range's first recorded value. No
  // usable baseline (or a flat/fallback line) -> null, shown with no arrow.
  const changePct = trend !== "flat" && first > 0 ? (Math.abs(changeUsd) / first) * 100 : null;
  const changePctLabel = changePct === null ? null : changePct < 0.1 ? "<0.1%" : `${changePct.toFixed(1)}%`;
  const hasEarn = earnUsdc > 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -2, transition: { duration: 0.15, ease: "easeOut" } }}
      whileTap={{ scale: 0.995, transition: { duration: 0.1 } }}
      className="glass-panel rounded-[2rem] relative overflow-hidden p-5 md:p-6 transition-shadow duration-200 hover:shadow-card dark:hover:shadow-card-dark"
    >
      <div className="portfolio-wash absolute inset-0" aria-hidden />
      {/* Top-left corner glow: same pattern as the rate card's vlite-halo (absolute, pointer-events-none, pulsing) in this card's cyan→lilac. Sits behind the content below; static under prefers-reduced-motion. */}
      <div
        className="portfolio-halo pointer-events-none absolute -top-16 -left-14 h-40 w-40 rounded-full blur-2xl animate-pulse-glow motion-reduce:animate-none"
        aria-hidden
      />

      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-sm text-ink-muted flex items-center gap-1.5">
            Total portfolio value
            <button
              onClick={onToggleHidden}
              aria-label={hidden ? "Show portfolio value" : "Hide portfolio value"}
              className="text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors"
            >
              {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </p>
          <p className="stat-mono text-3xl md:text-4xl font-bold mt-1">{hidden ? "••••••" : formatUsd(totalUsd)}</p>
          {!hidden && (
            <p
              className={clsx(
                "text-xs font-medium mt-1",
                trend === "up" ? "text-success" : trend === "down" ? "text-danger" : "text-ink-muted"
              )}
            >
              {changePctLabel !== null && `${trend === "up" ? "▲" : "▼"} ${changePctLabel} `}
              {range === "7d" ? "past 7 days" : "past 30 days"}
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-2">
        <div className="flex gap-1 glass-panel-flush rounded-full p-1">
          {(["7d", "30d"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={clsx(
                "px-3 py-1.5 rounded-full text-xs font-semibold transition-colors",
                range === r ? "bg-vlite-navy-light text-white" : "text-ink-muted hover:text-ink-light dark:hover:text-ink-dark"
              )}
            >
              {r}
            </button>
          ))}
        </div>
          {/* Opens the same Earn sheet Transfer uses, right here on Home (no navigation) — like Deposit / Send / Swap above. */}
          <button
            type="button"
            data-tour="earn"
            onClick={() => setTransferKind("earn")}
            className="rounded-full bg-vlite-navy-light px-3 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            Earn{hasEarn && earnApy !== undefined ? <span className="stat-mono ml-1">{earnApy.toFixed(1)}%</span> : null}
          </button>
        </div>
      </div>

      <div className={clsx("relative h-[92px] mt-4 -mx-2 transition-[filter] duration-200", hidden && "blur-md select-none")}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <defs>
              <linearGradient id="vlitePayAreaFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22D3EE" stopOpacity={0.3} />
                <stop offset="100%" stopColor="#7C3AED" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <XAxis dataKey="timestamp" hide />
            {!hidden && <Tooltip content={<CustomTooltip />} />}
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

      <div className={clsx("relative flex flex-wrap items-center gap-x-2 gap-y-1 mt-3", hidden && "blur-md select-none")}>
        {allocation.map((a, i) => {
          const pct = totalUsd > 0 ? (a.usdValue / totalUsd) * 100 : 0;
          return (
            <span key={a.symbol} className="flex items-center gap-1.5 text-xs">
              {i > 0 && <span className="text-ink-muted/50">·</span>}
              <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: a.color }} />
              <span className="text-ink-muted">{a.symbol}</span>
              <span className="stat-mono font-semibold">{pct.toFixed(1)}%</span>
            </span>
          );
        })}
        {allocation.length === 0 && !hasEarn && <p className="text-xs text-ink-muted">No balances yet — deposit to get started.</p>}
      </div>

      <div className="relative flex gap-3 mt-3">
        <button
          type="button"
          data-tour="add-funds"
          onClick={() => setSheet("add")}
          className="flex-1 h-10 rounded-full bg-vlite-navy-light text-white text-sm font-semibold transition-opacity hover:opacity-90"
        >
          Add funds
        </button>
        <button
          type="button"
          data-tour="transfer-funds"
          onClick={() => setSheet("transfer")}
          className="flex-1 h-10 rounded-full glass-panel-flush text-sm font-semibold"
        >
          Transfer funds
        </button>
      </div>

      <HomeActionSheet
        open={sheet === "add"}
        title="Add funds"
        tiles={addTiles}
        onClose={() => setSheet(null)}
      />
      <BuyWithCardSheet open={buyOpen} onClose={() => setBuyOpen(false)} />
      <TransferSheet kind={transferKind} onClose={() => setTransferKind(null)} />
      <HomeActionSheet
        open={sheet === "transfer"}
        title="Transfer funds"
        tiles={transferTiles}
        onClose={() => setSheet(null)}
      />
    </motion.div>
  );
}
