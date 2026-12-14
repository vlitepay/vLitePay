"use client";

import { ArrowRightLeft, Send, ChevronRight } from "lucide-react";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { TokenIcon } from "@/components/TokenIcon";
import { NetworkLogo } from "@/components/NetworkLogo";
import { TOKENS, type TokenSymbol } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useNetworkBalances } from "@/hooks/useNetworkBalances";
import { ARC_NETWORK } from "@/lib/networks";

/**
 * Premium asset detail sheet opened from Home "Your assets".
 * Read-only breakdown + entry points into existing Send / Move / Other chains sheets.
 * No balance math or transfer logic lives here.
 */
export function AssetDetailSheet({
  symbol,
  amount,
  price,
  hidden = false,
  onClose,
  onSend,
  onMove,
  onOther,
}: {
  symbol: TokenSymbol | null;
  amount: number;
  price: number;
  hidden?: boolean;
  onClose: () => void;
  onSend: () => void;
  onMove: () => void;
  onOther: () => void;
}) {
  const open = symbol !== null;
  const token = symbol ? TOKENS[symbol] : null;
  const { format, currency } = useDisplayCurrency();
  const localFirst = currency !== "USD";
  const usd = amount * price;

  // Always called (hooks rule). Cheap when sheet is closed; NetworksSheet already uses the same data.
  const { items, loading } = useNetworkBalances();

  const isUsdc = symbol === "USDC";
  // USDC: every network row. Other tokens only exist on Arc in this app.
  const chainRows = isUsdc
    ? items
    : [
        {
          network: ARC_NETWORK,
          usdc: amount,
          usd,
          address: null as string | null,
          walletId: null as string | null,
        },
      ];

  return (
    <HomeActionSheet
      open={open}
      title={token?.name ?? "Asset"}
      onClose={onClose}
      sheetClassName="flex flex-col max-h-[72dvh]"
      bodyClassName="transfer-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain"
    >
      {token && symbol && (
        <div className="space-y-4">
          {/* Hero balance */}
          <div className="sheet-card flex items-center gap-4">
            <TokenIcon symbol={symbol} size={52} />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-muted">{token.symbol}</p>
              <p className="stat-mono text-2xl font-bold tracking-tight truncate">
                {hidden ? "••••••" : formatTokenAmount(amount, symbol)}
              </p>
              <p className="text-sm text-ink-muted stat-mono mt-0.5">
                {hidden ? "••••" : format(usd)}
              </p>
            </div>
          </div>

          {/* Per-network breakdown */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted px-1 mb-2">
              {isUsdc ? "Across networks" : "On Arc"}
            </p>
            <ul className="glass-panel divide-y divide-black/[0.06] overflow-hidden !p-0 dark:divide-white/[0.06]">
              {chainRows.map(({ network, usdc: chainAmt, usd: chainUsd, address }) => {
                const missing = isUsdc && !network.isHome && !address;
                const showAmt = isUsdc ? chainAmt : amount;
                const showUsd = isUsdc ? chainUsd : usd;
                return (
                  <li key={network.key} className="flex min-h-[60px] items-center gap-3.5 px-4 py-3">
                    <NetworkLogo network={network} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold leading-tight">{network.label}</span>
                      <span className="mt-0.5 block text-xs text-ink-muted">
                        {network.isHome
                          ? isUsdc
                            ? "Home network"
                            : `${token.symbol} lives on Arc`
                          : network.gasSponsored
                            ? "Gas sponsored"
                            : "You pay gas"}
                      </span>
                    </span>
                    <span className="stat-mono shrink-0 text-right text-[14px] font-semibold">
                      {missing ? (
                        <span className="text-xs font-medium text-ink-muted">Not set up</span>
                      ) : loading && isUsdc && !network.isHome && showAmt == null ? (
                        <span className="text-xs font-medium text-ink-muted">…</span>
                      ) : hidden ? (
                        "••••"
                      ) : showAmt == null || showUsd == null ? (
                        <span className="text-xs font-medium text-ink-muted">Unavailable</span>
                      ) : (
                        <>
                          <span className="block">
                            {isUsdc
                              ? formatTokenAmount(showAmt, "USDC")
                              : formatTokenAmount(showAmt, symbol)}
                          </span>
                          <span className="block text-xs font-medium text-ink-muted">{format(showUsd)}</span>
                        </>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Actions — existing sheets only */}
          <div className="transfer-sheet-actions space-y-2.5">
            <button
              type="button"
              onClick={onSend}
              className="btn-vlite-primary w-full min-h-[52px] gap-2"
            >
              <Send size={17} aria-hidden />
              Send {token.symbol}
            </button>
            {isUsdc && (
              <>
                <button
                  type="button"
                  onClick={onMove}
                  className="w-full min-h-[52px] rounded-2xl font-semibold text-sm flex items-center justify-center gap-2 glass-panel-flush border border-black/10 dark:border-white/15 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                >
                  <ArrowRightLeft size={17} aria-hidden />
                  Move across networks
                </button>
                <button
                  type="button"
                  onClick={onOther}
                  className="w-full min-h-[48px] rounded-2xl font-semibold text-sm flex items-center justify-center gap-1.5 text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors"
                >
                  Send on other chains
                  <ChevronRight size={16} aria-hidden />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </HomeActionSheet>
  );
}
