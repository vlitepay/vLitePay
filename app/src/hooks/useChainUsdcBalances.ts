"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { readChainUsdcBalances, type ChainUsdcBalance } from "@/lib/chainUsdcBalances";

/** USDC on the four added chains for the connected (same-as-Arc) address. Read-only; nothing renders it yet. */
export function useChainUsdcBalances() {
  const { address } = useAccount();
  const [balances, setBalances] = useState<ChainUsdcBalance[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!address) {
      setBalances([]);
      return;
    }
    setLoading(true);
    try {
      setBalances(await readChainUsdcBalances(address));
    } finally {
      setLoading(false);
    }
  }, [address]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { balances, loading, refresh };
}
