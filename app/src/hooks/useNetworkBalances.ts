"use client";

import { useMemo } from "react";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { NETWORKS, type Network } from "@/lib/networks";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useChainUsdcBalances } from "@/hooks/useChainUsdcBalances";

export interface NetworkBalance {
  network: Network;
  /** USD value held on this network, or null when it could not be read (never shown as 0). */
  usd: number | null;
  /** USDC on this network as a number (Arc: the Arc USDC balance), or null when unknown. */
  usdc: number | null;
  /** Wallet address on this network, if the user has one there. */
  address: string | null;
  /** Circle wallet id on this network (not Arc), needed to sign from it. */
  walletId: string | null;
}

/**
 * Every network's balance in one place: Arc (all three tokens, priced) plus USDC on each added network, read at that
 * network's own wallet. `otherUsd` is what sits outside Arc, so Home can show a total across networks.
 */
export function useNetworkBalances() {
  const { balances: arcBalances } = useTokenBalances();
  const { rates } = useExchangeRates();
  const { isCircle, wallets, balances: chainBalances, loading, refresh } = useChainUsdcBalances();

  const items = useMemo<NetworkBalance[]>(() => {
    const symbols = Object.keys(TOKENS) as TokenSymbol[];
    return NETWORKS.map((network): NetworkBalance => {
      if (network.isHome) {
        const usd = symbols.reduce((sum, s) => sum + (arcBalances[s] ?? 0) * (rates.crypto[s] ?? 0), 0);
        return { network, usd, usdc: arcBalances.USDC ?? 0, address: null, walletId: null };
      }
      const wallet = wallets[network.circleBlockchain];
      const row = chainBalances.find((b) => b.key === network.key);
      const usdc = row?.balance != null ? Number(row.balance) : null;
      const usd = usdc !== null && Number.isFinite(usdc) ? usdc * (rates.crypto.USDC ?? 1) : null;
      return { network, usd, usdc: usdc !== null && Number.isFinite(usdc) ? usdc : null, address: wallet?.address ?? null, walletId: wallet?.id ?? null };
    });
  }, [arcBalances, rates, wallets, chainBalances]);

  const otherUsd = items.filter((i) => !i.network.isHome).reduce((s, i) => s + (i.usd ?? 0), 0);
  const totalUsd = items.reduce((s, i) => s + (i.usd ?? 0), 0);

  return { isCircle, items, otherUsd, totalUsd, loading, refresh };
}
