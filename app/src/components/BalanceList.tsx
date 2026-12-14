"use client";

import { motion } from "framer-motion";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { TokenIcon } from "@/components/TokenIcon";
import { VaultIcon } from "@/components/marketing/MarketingIcons";
import { TileArt } from "@/components/TileArt";
import type { TokenReadStatus } from "@/hooks/useTokenBalances";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";

export function BalanceList({
  balances,
  prices,
  statuses,
  hidden = false,
  earn = [],
  compact = false,
  onSelectAsset,
  onSelectEarn,
}: {
  balances: Record<TokenSymbol, number>;
  prices: Record<TokenSymbol, number>;
  /** Optional — when provided, a failed on-chain read is shown distinctly from a confirmed zero balance. */
  statuses?: Record<TokenSymbol, TokenReadStatus>;
  /** Mirrors the Home screen's portfolio-value eye toggle — masks amounts here too, per that same preference. */
  hidden?: boolean;
  /** Withdrawable Earn positions — one row per vault, only rows with amount > 0 are passed; omitted/empty shows nothing extra. */
  earn?: { key: string; asset: TokenSymbol; amount: number; shares: string | null }[];
  /** Home: list only the assets you hold (plus any whose read failed). With nothing held, all assets are shown so the list is never empty. */
  compact?: boolean;
  /** When set, each asset row opens the premium detail sheet (Send / Move entry points). */
  onSelectAsset?: (symbol: TokenSymbol) => void;
  /** When set, Earn rows open the existing Earn sheet. */
  onSelectEarn?: () => void;
}) {
  const allSymbols = Object.keys(TOKENS) as TokenSymbol[];
  const held = allSymbols.filter((s) => balances[s] > 0 || statuses?.[s] === "error");
  const hasEarn = earn.some((e) => e.amount > 0);
  const symbols = compact && (held.length > 0 || hasEarn) ? held : allSymbols;
  // Secondary line = value in the same currency as the portfolio total (USD when that is the display currency or no live rate exists).
  const { format, currency } = useDisplayCurrency();
  // Outside USD the local amount leads and the token amount sits underneath; USD keeps the token first.
  const localFirst = currency !== "USD";

  return (
    <div className="glass-panel overflow-hidden divide-y divide-white/20 dark:divide-white/5">
      {symbols.map((symbol, i) => {
        const token = TOKENS[symbol];
        const amount = balances[symbol];
        const usd = amount * prices[symbol];
        const failed = statuses?.[symbol] === "error";
        const interactive = !!onSelectAsset;
        const Row = interactive ? motion.button : motion.div;
        return (
          <Row
            key={symbol}
            type={interactive ? "button" : undefined}
            onClick={interactive ? () => onSelectAsset!(symbol) : undefined}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.06, duration: 0.35 }}
            whileTap={interactive ? { scale: 0.985, transition: { duration: 0.1 } } : undefined}
            className={
              "w-full flex items-center justify-between px-4 py-3.5 min-h-[64px] text-left transition-colors duration-150 " +
              (interactive
                ? "hover:bg-white/40 dark:hover:bg-white/5 active:bg-white/50 dark:active:bg-white/[0.07] cursor-pointer"
                : "hover:bg-white/40 dark:hover:bg-white/5")
            }
          >
            <div className="flex items-center gap-3 min-w-0">
              <TokenIcon symbol={symbol} size={40} />
              <div className="min-w-0">
                <p className="font-medium truncate">{token.name}</p>
                <p className="text-xs text-ink-muted">{token.symbol}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="text-right">
                {failed ? (
                  <p className="text-xs text-amber-500 dark:text-amber-400 flex items-center gap-1 justify-end">
                    <AlertTriangle size={12} />
                    Couldn’t load
                  </p>
                ) : (
                  <>
                    <p className="stat-mono font-semibold">
                      {hidden ? "••••" : localFirst ? format(usd) : formatTokenAmount(amount, symbol)}
                    </p>
                    <p className="text-xs text-ink-muted stat-mono">
                      {hidden ? "••••" : localFirst ? `${formatTokenAmount(amount, symbol)} ${symbol}` : format(usd)}
                    </p>
                  </>
                )}
              </div>
              {interactive && (
                <ChevronRight size={16} className="text-ink-muted opacity-60" aria-hidden />
              )}
            </div>
          </Row>
        );
      })}

      {earn
        .filter((e) => e.amount > 0)
        .map((e, j) => {
          const interactive = !!onSelectEarn;
          const Row = interactive ? motion.button : motion.div;
          return (
            <Row
              key={e.key}
              type={interactive ? "button" : undefined}
              onClick={interactive ? onSelectEarn : undefined}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: (symbols.length + j) * 0.06, duration: 0.35 }}
              whileTap={interactive ? { scale: 0.985, transition: { duration: 0.1 } } : undefined}
              className={
                "w-full flex items-center justify-between px-4 py-3.5 min-h-[64px] text-left transition-colors duration-150 " +
                (interactive
                  ? "hover:bg-white/40 dark:hover:bg-white/5 active:bg-white/50 dark:active:bg-white/[0.07] cursor-pointer"
                  : "hover:bg-white/40 dark:hover:bg-white/5")
              }
            >
              <div className="flex items-center gap-3">
                {/* Same stacked-coins artwork as the Transfer page's Earn tile (public/icons/transfer/earn.webp); the old vault glyph stays as the fallback if it can't load. */}
                <div className="h-10 w-10 shrink-0 flex items-center justify-center" aria-hidden>
                  <TileArt
                    image="/icons/transfer/earn.webp"
                    size={40}
                    fallback={
                      <div className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center bg-vlite-purple/10 text-vlite-purple dark:bg-vlite-cyan/10 dark:text-vlite-cyan">
                        <VaultIcon size={24} />
                      </div>
                    }
                  />
                </div>
                <div>
                  <p className="font-medium">Earn · {e.asset}</p>
                  {e.shares && <p className="text-xs text-ink-muted">{e.shares} shares</p>}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="text-right">
                  <p className="stat-mono font-semibold">
                    {hidden ? "••••" : localFirst ? format(e.amount * prices[e.asset]) : formatTokenAmount(e.amount, e.asset)}
                  </p>
                  <p className="text-xs text-ink-muted stat-mono">
                    {hidden ? "••••" : localFirst ? `${formatTokenAmount(e.amount, e.asset)} ${e.asset}` : format(e.amount * prices[e.asset])}
                  </p>
                </div>
                {interactive && (
                  <ChevronRight size={16} className="text-ink-muted opacity-60" aria-hidden />
                )}
              </div>
            </Row>
          );
        })}
    </div>
  );
}
