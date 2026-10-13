"use client";

import { useCallback, useEffect, useState } from "react";
import { readChainUsdcBalances, type ChainUsdcBalance } from "@/lib/chainUsdcBalances";
import { useChainWallets } from "@/hooks/useChainWallets";

/** USDC on the four added chains, each read at that chain's OWN Circle wallet address. Failed read = null, never 0. */
export function useChainUsdcBalances() {
  const { isCircle, wallets, loading: walletsLoading } = useChainWallets();
  const [balances, setBalances] = useState<ChainUsdcBalance[]>([]);
  const [loading, setLoading] = useState(false);

  const walletKey = Object.entries(wallets)
    .map(([k, w]) => `${k}:${w.address}`)
    .sort()
    .join(",");

  const refresh = useCallback(async () => {
    if (!isCircle) {
      setBalances([]);
      return;
    }
    const byChain: Record<string, string | undefined> = {};
    for (const [k, w] of Object.entries(wallets)) byChain[k] = w.address;
    setLoading(true);
    try {
      setBalances(await readChainUsdcBalances(byChain));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCircle, walletKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { isCircle, wallets, balances, loading: loading || walletsLoading, refresh };
}
