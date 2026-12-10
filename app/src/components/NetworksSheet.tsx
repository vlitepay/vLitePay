"use client";

import clsx from "clsx";
import { ArrowRightLeft, Fuel, Sparkles } from "lucide-react";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { NetworkLogo } from "@/components/NetworkLogo";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useNetworkBalances } from "@/hooks/useNetworkBalances";

/**
 * Every network the wallet can hold money on: balance, gas status, and one button to move between them. Read-only apart from
 * that button. A network the person has no wallet on yet says so instead of showing a made-up zero.
 */
export function NetworksSheet({
  open,
  onClose,
  totalUsd,
  earnUsd,
  hidden,
  onMove,
}: {
  open: boolean;
  onClose: () => void;
  /** The same total the Home card shows (all networks plus Earn), so the two never disagree. */
  totalUsd: number;
  /** Earn position on Arc, in USD; listed as its own line so the rows add up to the total. */
  earnUsd: number;
  hidden: boolean;
  onMove: () => void;
}) {
  const { format } = useDisplayCurrency();
  const { items, isCircle } = useNetworkBalances();
  // Without a Circle wallet only the home network is available, so don't list networks that can't be used.
  const visible = isCircle ? items : items.filter((i) => i.network.isHome);

  return (
    <HomeActionSheet
      open={open}
      title="Networks"
      onClose={onClose}
      sheetClassName="flex flex-col max-h-[85dvh]"
      bodyClassName="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      footer={
        isCircle ? (
          <button type="button" onClick={onMove} className="btn-vlite-primary w-full min-h-[52px]">
            <ArrowRightLeft size={17} aria-hidden /> Move across networks
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div className="glass-panel p-5 text-center">
          <p className="text-xs text-ink-muted">Total across networks</p>
          <p className="stat-mono mt-1 text-3xl font-bold tracking-[-0.03em]">{hidden ? "••••••" : format(totalUsd)}</p>
        </div>

        <ul className="glass-panel divide-y divide-black/[0.06] overflow-hidden !p-0 dark:divide-white/[0.06]">
          {visible.map(({ network, usd, address }) => {
            const missing = !network.isHome && !address;
            return (
              <li key={network.key} className="flex min-h-[64px] items-center gap-3.5 px-4 py-3.5">
                <NetworkLogo network={network} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold leading-tight">{network.label}</span>
                  <span
                    className={clsx(
                      "mt-0.5 flex items-center gap-1 text-xs",
                      network.gasSponsored ? "text-success" : "text-ink-muted"
                    )}
                  >
                    <Fuel size={11} aria-hidden />
                    {network.isHome ? "USDC pays the gas" : network.gasSponsored ? "Gas is free" : "You pay gas"}
                  </span>
                </span>
                <span className="stat-mono shrink-0 text-right text-[15px] font-semibold">
                  {missing ? (
                    <span className="text-xs font-medium text-ink-muted">Not set up</span>
                  ) : hidden ? (
                    "••••"
                  ) : usd === null ? (
                    <span className="text-xs font-medium text-ink-muted">Unavailable</span>
                  ) : (
                    format(usd)
                  )}
                </span>
              </li>
            );
          })}
          {earnUsd > 0 && (
            <li className="flex min-h-[64px] items-center gap-3.5 px-4 py-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full glass-panel-flush text-success" aria-hidden>
                <Sparkles size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold leading-tight">Earn</span>
                <span className="mt-0.5 block text-xs text-ink-muted">Saved on Arc</span>
              </span>
              <span className="stat-mono shrink-0 text-right text-[15px] font-semibold">{hidden ? "••••" : format(earnUsd)}</span>
            </li>
          )}
        </ul>

        {!isCircle && (
          <p className="px-1 text-center text-xs text-ink-muted">
            Other networks come with email or Google sign-in. With a connected wallet, you use Arc.
          </p>
        )}
      </div>
    </HomeActionSheet>
  );
}
