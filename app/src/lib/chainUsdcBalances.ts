import { createPublicClient, defineChain, formatUnits, http } from "viem";
import { CIRCLE_WALLET_CHAINS } from "@/lib/constants";

const balanceOfAbi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

export interface ChainUsdcBalance {
  key: string;
  label: string;
  circleBlockchain: string;
  /** This chain's own Circle wallet address (NOT the Arc address), or null if the user has no wallet here. */
  address: string | null;
  /** Formatted USDC (6 decimals), or null when the read failed or there is no wallet — a failed read is never shown as 0. */
  balance: string | null;
}

/**
 * USDC balance on each added chain, read from that chain's RPC at THAT chain's wallet address (`addressByBlockchain`,
 * keyed by Circle code, e.g. "BASE-SEPOLIA"). Chains fail independently.
 */
export async function readChainUsdcBalances(addressByBlockchain: Record<string, string | undefined>): Promise<ChainUsdcBalance[]> {
  return Promise.all(
    CIRCLE_WALLET_CHAINS.map(async (c): Promise<ChainUsdcBalance> => {
      const address = addressByBlockchain[c.circleBlockchain] ?? null;
      const base = { key: c.key, label: c.label, circleBlockchain: c.circleBlockchain, address };
      if (!address) return { ...base, balance: null };
      try {
        const client = createPublicClient({
          chain: defineChain({
            id: c.chainId,
            name: c.label,
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: { default: { http: [c.rpcUrl] } },
          }),
          transport: http(c.rpcUrl),
        });
        const raw = await client.readContract({
          address: c.usdc,
          abi: balanceOfAbi,
          functionName: "balanceOf",
          args: [address as `0x${string}`],
        });
        return { ...base, balance: formatUnits(raw as bigint, 6) };
      } catch {
        return { ...base, balance: null };
      }
    })
  );
}
