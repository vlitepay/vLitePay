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
  /** Formatted USDC (6 decimals), or null when this chain's read failed — a failed read is never shown as 0. */
  balance: string | null;
}

/** USDC balance of `address` on each added chain, read straight from that chain's RPC. Chains fail independently. */
export async function readChainUsdcBalances(address: `0x${string}`): Promise<ChainUsdcBalance[]> {
  return Promise.all(
    CIRCLE_WALLET_CHAINS.map(async (c): Promise<ChainUsdcBalance> => {
      const base = { key: c.key, label: c.label, circleBlockchain: c.circleBlockchain };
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
        const raw = await client.readContract({ address: c.usdc, abi: balanceOfAbi, functionName: "balanceOf", args: [address] });
        return { ...base, balance: formatUnits(raw as bigint, 6) };
      } catch {
        return { ...base, balance: null };
      }
    })
  );
}
