"use client";

import { useReadContract } from "wagmi";
import { CONTRACTS } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";

/** Platform fee on sends and moves, in basis points: the same on-chain setting Send reads (P2PEscrow.sendFeeBps), 25 until it loads. */
export function useSendFeeBps(): number {
  const { data } = useReadContract({
    address: CONTRACTS.p2pEscrow,
    abi: p2pEscrowAbi,
    functionName: "sendFeeBps",
    query: { enabled: !!CONTRACTS.p2pEscrow },
  });
  return data ? Number(data) : 25;
}
