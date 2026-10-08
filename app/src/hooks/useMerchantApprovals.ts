"use client";

import { useMemo } from "react";
import { useReadContracts } from "wagmi";
import { CONTRACTS } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";

/**
 * Current on-chain approval (`isApprovedMerchant`) for a set of merchants —
 * one batched read of an existing view, no scans. Returns lowercased
 * address -> approved, containing ONLY addresses whose read succeeded: a
 * merchant that is missing from the map is "unknown", and callers must NOT
 * treat unknown as restricted (a failed or in-flight read never hides an offer).
 */
export function useMerchantApprovals(merchants: (string | undefined)[]): Record<string, boolean> {
  const key = merchants.map((m) => m?.toLowerCase() ?? "").join(",");
  const unique = useMemo(
    () => Array.from(new Set(key.split(",").filter(Boolean))) as `0x${string}`[],
    [key]
  );

  const { data } = useReadContracts({
    contracts: unique.map((m) => ({
      address: CONTRACTS.p2pEscrow,
      abi: p2pEscrowAbi,
      functionName: "isApprovedMerchant" as const,
      args: [m] as const,
    })),
    query: {
      enabled: unique.length > 0 && !!CONTRACTS.p2pEscrow,
      refetchInterval: 12_000,
      refetchOnWindowFocus: true,
    },
  });

  return useMemo(() => {
    const map: Record<string, boolean> = {};
    data?.forEach((r, i) => {
      if (r.status === "success") map[unique[i]] = r.result as boolean;
    });
    return map;
  }, [data, unique]);
}
