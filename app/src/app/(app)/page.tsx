"use client";

import { useMemo, useState } from "react";
import { SendAgainRow } from "@/components/SendAgainRow";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { PortfolioChart } from "@/components/PortfolioChart";
import { HomeRecentCard } from "@/components/HomeRecentCard";
import { WelcomeTour } from "@/components/WelcomeTour";
import { HomePromoOverlay } from "@/components/HomePromoOverlay";
import { BalanceList } from "@/components/BalanceList";
import { HomeGreeting } from "@/components/HomeGreeting";
import { LocalCurrencyDefault } from "@/components/LocalCurrencyDefault";
import { LiveTicker } from "@/components/LiveTicker";
import { GetStartedCard } from "@/components/GetStartedCard";
import { InstallAppCard } from "@/components/InstallAppCard";
import { SectionHeader } from "@/components/SectionHeader";
import { PullToRefresh } from "@/components/PullToRefresh";
import { AssetDetailSheet } from "@/components/AssetDetailSheet";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useEarnVaults, useEarnPositions } from "@/hooks/useAppKitEarn";
import { useChainUsdcBalances } from "@/hooks/useChainUsdcBalances";
import { formatEarnShares } from "@/lib/appKitEarn";
import { useVLiteStore } from "@/store/useVLiteStore";
import { TokenSymbol } from "@/lib/constants";

export default function HomePage() {
  const { balances, statuses, isConnected, refetch: refetchBalances } = useTokenBalances();
  const { rates, refetch: refetchRates } = useExchangeRates();
  // "Send again": hand the tapped username to the Send panel, then ask the balance card to open the Send sheet.
  const [sendRequest, setSendRequest] = useState(0);
  const sendTo = (username: string) => {
    useSendPrefillStore.getState().setRecipient(username);
    setSendRequest((n) => n + 1);
  };
  const portfolioHidden = useVLiteStore((s) => s.portfolioHidden);
  const togglePortfolioHidden = useVLiteStore((s) => s.togglePortfolioHidden);

  // Asset detail sheet (Your assets row → balance + chains → Send / Move).
  const [assetSymbol, setAssetSymbol] = useState<TokenSymbol | null>(null);
  const [transferKind, setTransferKind] = useState<TransferSheetKind | null>(null);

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

  function openTransferFromAsset(kind: TransferSheetKind, token?: TokenSymbol) {
    setAssetSymbol(null);
    if (token) {
      // Prefill Send with this asset; recipient stays empty unless already set.
      useSendPrefillStore.getState().setPrefill({
        recipient: useSendPrefillStore.getState().recipient,
        token,
      });
    }
    setTransferKind(kind);
  }

  return (
    <PullToRefresh onRefresh={handleRefresh}>
      <div className="space-y-4 animate-slide-up">
        {!isConnected && (
          <div className="glass-panel px-4 py-3 text-sm text-ink-muted text-center">
            Connect your wallet or sign in with email to see live balances.
          </div>
        )}

        <HomePromoOverlay />

        <LocalCurrencyDefault />

        <HomeGreeting />

        <PortfolioChart
          totalUsd={totalUsd}
          balances={balances}
          prices={prices}
          earnUsdc={earnUsd}
          earnApy={earnRowsBase.length === 1 ? earnRowsBase[0].apy : undefined}
          hidden={portfolioHidden}
          onToggleHidden={togglePortfolioHidden}
          sendRequest={sendRequest}
        />

        <GetStartedCard hasFunds={totalUsd > 0} />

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
            onSelectAsset={(symbol) => setAssetSymbol(symbol)}
            onSelectEarn={() => setTransferKind("earn")}
          />
        </section>

        <HomeRecentCard />

        <InstallAppCard />
      </div>

      <AssetDetailSheet
        symbol={assetSymbol}
        amount={assetSymbol ? balances[assetSymbol] ?? 0 : 0}
        price={assetSymbol ? prices[assetSymbol] ?? 0 : 0}
        hidden={portfolioHidden}
        onClose={() => setAssetSymbol(null)}
        onSend={() => openTransferFromAsset("send", assetSymbol ?? undefined)}
        onMove={() => openTransferFromAsset("networks")}
        onOther={() => openTransferFromAsset("other")}
      />

      <TransferSheet kind={transferKind} onClose={() => setTransferKind(null)} />
    </PullToRefresh>
  );
}
