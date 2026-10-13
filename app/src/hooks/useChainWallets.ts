"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { getCircleSession } from "@/lib/circleSession";

export interface ChainWallet {
  id: string;
  address: `0x${string}`;
}

/**
 * The user's Circle wallet on each chain, keyed by Circle code ("ARC-TESTNET", "BASE-SEPOLIA", …). These wallets have
 * DIFFERENT addresses per chain group — never assume the Arc address applies elsewhere. Circle sessions only (a
 * WalletConnect user has no Circle wallets). Read-only: it doesn't refresh or otherwise touch the session.
 */
export function useChainWallets() {
  const { connector, address } = useAccount();
  const isCircle = connector?.id === "circle-email";
  const [wallets, setWallets] = useState<Record<string, ChainWallet>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isCircle || !address) {
      setWallets({});
      return;
    }
    let cancelled = false;
    (async () => {
      const session = getCircleSession();
      if (!session) return;
      setLoading(true);
      try {
        const res = await fetch("/api/circle/wallets", { headers: { "x-user-token": session.userToken } });
        if (!res.ok) return;
        const { wallets: list } = await res.json();
        const map: Record<string, ChainWallet> = {};
        for (const w of list ?? []) {
          if (w?.blockchain && w?.id && w?.address) map[w.blockchain] = { id: w.id, address: w.address };
        }
        if (!cancelled) setWallets(map);
      } catch {
        // leave empty — the section just shows no wallets
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isCircle, address]);

  return { isCircle, wallets, loading };
}
