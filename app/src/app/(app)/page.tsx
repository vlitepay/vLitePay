"use client";

import { useEffect, useMemo, useState } from "react";
import { SendAgainRow } from "@/components/SendAgainRow";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { PortfolioChart } from "@/components/PortfolioChart";
import { HomeRecentCard } from "@/components/HomeRecentCard";
import { WelcomeTour } from "@/components/WelcomeTour";
import { HomePromoOverlay } from "@/components/HomePromoOverlay";
import { BalanceList } from "@/components/BalanceList";
import { HomeGreeting } from "@/components/HomeGreeting";
import { LiveTicker } from "@/components/LiveTicker";
import { SectionHeader } from "@/components/SectionHeader";
import { PullToRefresh } from "@/components/PullToRefresh";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useEarnVaults, useEarnPositions } from "@/hooks/useAppKitEarn";
import { useChainUsdcBalances } from "@/hooks/useChainUsdcBalances";
import { formatEarnShares } from "@/lib/appKitEarn";
import { useVLiteStore } from "@/store/useVLiteStore";
import { TokenSymbol } from "@/lib/constants";

const DAY_MS = 86_400_000;
// Don't append a new history point more than once every 30 minutes — the
// user having the app open shouldn't spam the stored series; instead the
// most recent point just gets updated in place until this interval passes.
const MIN_SNAPSHOT_INTERVAL_MS = 30 * 60 * 1000;

export default function HomePage() {
  const { balances, statuses, isConnected, refetch: refetchBalances } = useTokenBalances();
  const { rates, refetch: refetchRates } = useExchangeRates();
  const portfolioHistory = useVLiteStore((s) => s.portfolioHistory);
  const setPortfolioHistory = useVLiteStore((s) => s.setPortfolioHistory);
  // "Send again": hand the tapped username to the Send panel, then ask the balance card to open the Send sheet.
  const [sendRequest, setSendRequest] = useState(0);
  const sendTo = (username: string) => {
    useSendPrefillStore.getState().setRecipient(username);
    setSendRequest((n) => n + 1);
  };
  const portfolioHidden = useVLiteStore((s) => s.portfolioHidden);
  const togglePortfolioHidden = useVLiteStore((s) => s.togglePortfolioHidden);

  // Earn — read-only positions for every vault exploreVaults returned
  // (USDC/EURC). Deposit/withdraw are never called here.
  const { vaults: earnVaults } = useEarnVaults();
  const { positions: earnPositions, refresh: refreshEarnPositions } = useEarnPositions(earnVaults);

  // Absent/unparseable position -> 0, same as "no balances yet" for spot
  // tokens — never fabricated. A vault only becomes an Earn row/slice when
  // its own withdrawable amount is genuinely > 0, and only vaults that
  // exploreVaults actually returned are ever considered (no invented EURC).
  const earnRowsBase = (earnVaults ?? []).flatMap((v) => {
    const pos = earnPositions[v.vaultAddress];
    const amount = pos?.currentBalance ? Number(pos.currentBalance) || 0 : 0;
    return amount > 0
      ? [{ key: v.vaultAddress, asset: v.asset as TokenSymbol, amount, shares: formatEarnShares(pos?.shares), apy: v.apy }]
      : [];
  });

  // USDC the person's Circle wallets hold on the other CCTP chains (Base, Ethereum, Arbitrum, Avalanche) — a read-only look at each
  // chain's own wallet address via that chain's public RPC. Display only: it feeds the headline total below and nothing else, so
  // Send / Swap / P2P / Earn still only ever see (and spend) the Arc balances above. A chain whose read fails counts as 0.
  const { balances: chainUsdc, refresh: refreshChainUsdc } = useChainUsdcBalances();

  async function handleRefresh() {
    await Promise.all([
      refetchBalances(),
      refetchRates(),
      refreshEarnPositions(),
      refreshChainUsdc(),
    ]);
  }

  const prices: Record<TokenSymbol, number> = {
    USDC: rates.crypto.USDC,
    EURC: rates.crypto.EURC,
    cirBTC: rates.crypto.cirBTC,
  };

  // Each Earn position valued at its own asset's price (USDC or EURC).
  const earnUsd = earnRowsBase.reduce((sum, r) => sum + r.amount * prices[r.asset], 0);

  // Other-chain USDC in USD (USDC price, same as Arc USDC). A null/failed read is 0 here, never an error and never a guess.
  const otherChainUsd = chainUsdc.reduce((sum, c) => sum + (Number(c.balance) || 0), 0) * prices.USDC;

  // Spot USDC + EURC + cirBTC on Arc, plus Earn positions, plus read-only USDC on other chains — Earn and other-chain USDC aren't
  // part of `balances` (separate reads, not spendable Arc balances), so each is added once, never double-counted.
  const totalUsd = useMemo(
    () => (Object.keys(balances) as TokenSymbol[]).reduce((sum, s) => sum + balances[s] * prices[s], 0) + earnUsd + otherChainUsd,
    [balances, prices, earnUsd, otherChainUsd]
  );

  // Records a REAL snapshot of the portfolio's total value each time it's
  // known, rather than synthesizing a plausible-looking trend line — this
  // used to be a deterministic sine-wave generator that had no relationship
  // to the actual portfolio at all, which is why the trend arrow could show
  // red even while the balance was rising. Snapshots persist in
  // useVLiteStore (see partialize there) and accumulate into real 7d/30d
  // history over time.
  useEffect(() => {
    if (totalUsd <= 0) return; // don't record while balances haven't loaded yet — that would record a false zero
    const now = Date.now();

    (["7d", "30d"] as const).forEach((range) => {
      const days = range === "7d" ? 7 : 30;
      const cutoff = now - days * DAY_MS;
      const pruned = portfolioHistory[range].filter((p) => p.timestamp >= cutoff);
      const last = pruned[pruned.length - 1];

      if (last && now - last.timestamp < MIN_SNAPSHOT_INTERVAL_MS) {
        setPortfolioHistory(range, [...pruned.slice(0, -1), { timestamp: now, valueUsd: totalUsd }]);
      } else {
        setPortfolioHistory(range, [...pruned, { timestamp: now, valueUsd: totalUsd }]);
      }
    });
    // Deliberately excludes portfolioHistory/setPortfolioHistory — this
    // should only re-run when the portfolio's actual value changes, not
    // every time it writes its own update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalUsd]);

  // Until enough real snapshots have accumulated, show an honest flat line
  // at the current value instead of a fabricated up/down shape — no fake
  // movement, and the trend indicator (computed in PortfolioChart from
  // first vs last point) naturally reads as neutral for a flat line rather
  // than defaulting to a misleading red.
  const history = useMemo(() => {
    const withFallback = (points: typeof portfolioHistory["7d"], days: number) => {
      if (points.length >= 2) return points;
      const now = Date.now();
      return [
        { timestamp: now - days * DAY_MS, valueUsd: totalUsd },
        { timestamp: now, valueUsd: totalUsd },
      ];
    };
    return {
      "7d": withFallback(portfolioHistory["7d"], 7),
      "30d": withFallback(portfolioHistory["30d"], 30),
    };
  }, [portfolioHistory, totalUsd]);

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div className="space-y-5 animate-slide-up">
        {!isConnected && (
          <div className="glass-panel px-4 py-3 text-sm text-ink-muted text-center">
            Connect your wallet or sign in with email to see live balances.
          </div>
        )}

        <HomePromoOverlay />

        <HomeGreeting />

        <PortfolioChart
          totalUsd={totalUsd}
          balances={balances}
          prices={prices}
          earnUsdc={earnUsd}
          earnApy={earnRowsBase.length === 1 ? earnRowsBase[0].apy : undefined}
          history={history}
          hidden={portfolioHidden}
          onToggleHidden={togglePortfolioHidden}
          sendRequest={sendRequest}
        />

        <LiveTicker href="/p2p" />

        <SendAgainRow onSelect={sendTo} />

        <WelcomeTour />

        <section>
          <SectionHeader title="Your assets" />
          <BalanceList
            balances={balances}
            prices={prices}
            statuses={statuses}
            hidden={portfolioHidden}
            earn={earnRowsBase}
            compact
          />
        </section>

        <HomeRecentCard />

        <p className="text-[11px] text-ink-muted text-center px-6 pb-2">
          vLitePay is a technology platform only. Users and merchants handle their own KYC/AML.
        </p>
      </div>
    </PullToRefresh>
  );
}
