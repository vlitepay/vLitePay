import { CCTP_CHAINS, CIRCLE_ALL_BLOCKCHAINS, CIRCLE_WALLET_CHAINS, TOKENS, arcTestnet, gasNoteFor } from "@/lib/constants";
import { CCTP_DOMAIN } from "@/lib/cctp";

/**
 * One list of every network the app can hold or move money on, built entirely from the constants that already exist
 * (Arc's chain definition, the Circle wallet chains and the CCTP chain list). Nothing here is a second source of truth:
 * add a chain to those constants and it shows up everywhere this registry is used.
 */
export interface Network {
  key: string;
  /** Full name, e.g. "Base Sepolia". Arc is just "Arc". */
  label: string;
  /** First word, for tight spaces. */
  shortName: string;
  circleBlockchain: string;
  chainId: number;
  /** The chain the app signs on directly (Arc). Every other network is reached through the user's Circle wallet there. */
  isHome: boolean;
  /** CCTP domain, used for cross-chain moves. */
  cctpDomain: number;
  usdc: string;
  explorerTxUrl: string;
  /** True when a Gas Station policy is configured for this chain (NEXT_PUBLIC_GAS_STATION_CHAINS). Arc pays gas in USDC, so it needs none. */
  gasSponsored: boolean;
  logo: string;
}

/** Logo files shipped in /public/chains, keyed by network key. */
const NETWORK_LOGOS: Record<string, string> = {
  arc: "/chains/arc.svg",
  base_sepolia: "/chains/base.png",
  arbitrum_sepolia: "/chains/arbitrum.svg",
  ethereum_sepolia: "/chains/ethereum.svg",
  avalanche_fuji: "/chains/avalanche.svg",
};

const ARC_KEY = "arc";

const arcNetwork: Network = {
  key: ARC_KEY,
  label: "Arc",
  shortName: "Arc",
  circleBlockchain: CIRCLE_ALL_BLOCKCHAINS[0],
  chainId: arcTestnet.id,
  isHome: true,
  cctpDomain: CCTP_DOMAIN.arc,
  usdc: TOKENS.USDC.address,
  explorerTxUrl: `${arcTestnet.blockExplorers.default.url}/tx/`,
  gasSponsored: true,
  logo: NETWORK_LOGOS[ARC_KEY],
};

const addedNetworks: Network[] = CIRCLE_WALLET_CHAINS.map((c) => {
  const cctp = CCTP_CHAINS.find((x) => x.key === c.key);
  return {
    key: c.key,
    label: c.label,
    shortName: c.label.split(" ")[0],
    circleBlockchain: c.circleBlockchain,
    chainId: c.chainId,
    isHome: false,
    cctpDomain: cctp?.domain ?? -1,
    usdc: c.usdc,
    explorerTxUrl: c.explorerTxUrl,
    gasSponsored: gasNoteFor(c.circleBlockchain) === null,
    logo: NETWORK_LOGOS[c.key] ?? "",
  };
});

export const ARC_NETWORK = arcNetwork;
export const ADDED_NETWORKS: Network[] = addedNetworks;
/** Arc first, then the added networks in the order the app lists them. */
export const NETWORKS: Network[] = [arcNetwork, ...addedNetworks];

export function getNetwork(key: string): Network | undefined {
  return NETWORKS.find((n) => n.key === key);
}
