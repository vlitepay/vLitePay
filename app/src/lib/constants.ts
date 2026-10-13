import { defineChain } from "viem";

/**
 * Supabase Storage bucket names. Buckets themselves (with size limits, MIME
 * restrictions, and RLS policies) are created via the SQL migration run in
 * Supabase's SQL Editor — these constants just avoid hardcoding bucket-id
 * strings once an upload path is eventually built (lib/supabase-admin.ts,
 * for a future service-role upload route).
 *
 * `avatars` — public read, profile pictures.
 * `evidence` — private, future payment-proof / dispute files.
 *
 * Not used anywhere yet; no upload/download logic exists at this stage.
 */
export const STORAGE_BUCKETS = {
  avatars: "avatars",
  evidence: "evidence",
} as const;

export type StorageBucket = (typeof STORAGE_BUCKETS)[keyof typeof STORAGE_BUCKETS];

/**
 * Server-side validation limits for uploads to the `evidence` bucket —
 * intentionally identical to that bucket's SQL-level `file_size_limit`/
 * `allowed_mime_types` (see the storage migration). Supabase itself already
 * enforces these at the bucket level, but checking here too lets the API
 * route (app/api/evidence/upload/route.ts) return a clear error before
 * attempting the upload, rather than surfacing a raw Storage error.
 */
export const EVIDENCE_UPLOAD_LIMITS = {
  maxSizeBytes: 10 * 1024 * 1024, // 10 MB — matches the SQL migration
  allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const,
};

/**
 * Arc Testnet chain definition for viem/wagmi.
 *
 * `contracts.multicall3` is set explicitly to Arc's confirmed-deployed
 * Multicall3 instance (see https://docs.arc.io/arc/references/contract-addresses,
 * "Common Ethereum contracts" section). Without this, viem doesn't reliably
 * know a custom chain has Multicall3 available, so wagmi's `useReadContracts`
 * can end up firing one separate `eth_call` per contract instead of batching
 * them into a single aggregated call. Arc's public testnet RPC is documented
 * to rate-limit (HTTP 429) under exactly this kind of per-call polling load,
 * which is why USDC's balance (first in the request) would come back fine
 * while EURC/cirBTC (sent right after, in the same render) intermittently
 * failed — not a decimals/address bug, but an RPC request-volume problem.
 * Explicitly wiring Multicall3 collapses all token balance reads into one
 * request, which avoids that failure mode entirely.
 *
 * The RPC URL below points at our own /api/rpc proxy rather than
 * the public Arc RPC directly — that public endpoint doesn't
 * reliably send CORS headers for browser requests, which surfaced as
 * intermittent "unknown RPC error" failures specifically on longer-running
 * flows (Circle's PIN-confirm-then-broadcast round trip takes much longer
 * than a WalletConnect wallet handing back a hash, giving the flaky RPC
 * more chances to fail before `waitForTransactionReceipt` succeeds). The
 * proxy makes the actual request server-side, where CORS doesn't apply, and
 * forwards the response verbatim — see app/api/rpc/route.ts.
 */
export const arcTestnet = defineChain({
  id: 5042002,
  name: "Arc Testnet",
  nativeCurrency: { name: "USD Coin", symbol: "USDC", decimals: 6 },
  rpcUrls: {
    default: { http: ["/api/rpc"] },
  },
  blockExplorers: {
    default: { name: "ArcScan", url: "https://testnet.arcscan.app" },
  },
  contracts: {
    multicall3: {
      address: "0xcA11bde05977b3631167028862bE2a173976CA11",
    },
  },
  testnet: true,
});

export type TokenSymbol = "USDC" | "EURC" | "cirBTC";

export interface TokenConfig {
  symbol: TokenSymbol;
  name: string;
  address: `0x${string}`;
  decimals: number;
  color: string; // used for chart legends / badges
  icon: string; // simple emoji/glyph fallback; swap for SVG icons as design matures
  /** Official Circle token logo, served from /public/tokens — see components/TokenIcon.tsx. */
  iconSrc: string;
}

/** Arc Testnet token registry — addresses per project brief. Owner can extend via admin panel later. */
export const TOKENS: Record<TokenSymbol, TokenConfig> = {
  USDC: {
    symbol: "USDC",
    name: "USD Coin",
    address: "0x3600000000000000000000000000000000000000",
    decimals: 6,
    color: "#22D3EE",
    icon: "$",
    iconSrc: "/tokens/usdc.svg",
  },
  EURC: {
    symbol: "EURC",
    name: "Euro Coin",
    address: "0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a",
    decimals: 6,
    color: "#7C3AED",
    icon: "€",
    iconSrc: "/tokens/eurc.svg",
  },
  cirBTC: {
    symbol: "cirBTC",
    name: "Circle Bitcoin",
    address: "0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF",
    decimals: 8,
    color: "#FBBF24",
    icon: "₿",
    iconSrc: "/tokens/cirbtc.svg",
  },
};

/** Circle CCTP TokenMessenger on Arc Testnet — confirmed address, domain 26. */
export const ARC_CCTP_TOKEN_MESSENGER = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA" as `0x${string}`;
/** Arc Testnet's own Circle CCTP domain id (used by other chains when bridging INTO Arc). */
export const ARC_CCTP_DOMAIN = 26;

export const CONTRACTS = {
  usernameRegistry: (process.env.NEXT_PUBLIC_USERNAME_REGISTRY_ADDRESS || "") as `0x${string}`,
  p2pEscrow: (process.env.NEXT_PUBLIC_P2P_ESCROW_ADDRESS || "") as `0x${string}`,
  /** Circle CCTP TokenMessenger on Arc Testnet, used for outbound cross-chain sends. */
  tokenMessenger: (process.env.NEXT_PUBLIC_CCTP_TOKEN_MESSENGER_ADDRESS || ARC_CCTP_TOKEN_MESSENGER) as `0x${string}`,
  /**
   * SendWithFee helper (contracts/src/SendWithFee.sol) — collapses Send's
   * fee-on flow into a single atomic transaction/confirmation. Empty by
   * default/until deployed: hooks/useSend.ts's useLocalSend falls back to
   * the previous two-separate-transfers behavior whenever this is unset,
   * so leaving it blank is safe, not a broken state. Set
   * NEXT_PUBLIC_SEND_WITH_FEE_ADDRESS after running
   * `forge script script/DeploySendWithFee.s.sol:DeploySendWithFee
   * --rpc-url arc_testnet --broadcast --verify -vvvv` to enable the
   * single-confirmation path.
   */
  sendWithFee: (process.env.NEXT_PUBLIC_SEND_WITH_FEE_ADDRESS || "") as `0x${string}`,
  /**
   * Circle StableFX's on-chain PvP settlement contract on Arc Testnet —
   * NOT a custom AMM/swap contract of ours, just where to point the
   * Permit2 signature at. Empty by default:
   * the Swap tab renders in a disabled state with clear copy whenever
   * this (or STABLEFX_API_KEY, checked server-side) isn't set. Fill in
   * once Circle's Arc Testnet FxEscrow address is confirmed.
   */
  fxEscrow: (process.env.NEXT_PUBLIC_FX_ESCROW_ADDRESS || "") as `0x${string}`,
  /** Uniswap Permit2 — same canonical contract address across chains once deployed on Arc. */
  permit2: (process.env.NEXT_PUBLIC_PERMIT2_ADDRESS || "") as `0x${string}`,
};

/** StableFX's own token restriction (USDC/EURC only) — used only by the still-present, unmounted /api/stablefx/* backend routes; no UI reads this anymore. */
export const SWAPPABLE_TOKENS = ["USDC", "EURC"] as const;
export type SwappableToken = (typeof SWAPPABLE_TOKENS)[number];

/** Arc Testnet's official Swap-supported set for Circle App Kit — USDC, EURC, cirBTC only, no other tokens, no cross-chain this pass. */
export const APPKIT_SWAP_TOKENS = ["USDC", "EURC", "cirBTC"] as const;
export type AppKitSwapToken = (typeof APPKIT_SWAP_TOKENS)[number];

/** Arc Testnet's idle-yield set for Circle App Kit Earn (kit.earn.*) — USDC/EURC only, no cirBTC, no cross-chain this pass. */
export const APPKIT_EARN_ASSETS = ["USDC", "EURC"] as const;
export type AppKitEarnAsset = (typeof APPKIT_EARN_ASSETS)[number];

export const CCTP_CHAINS = [
  { key: "arc", label: "Arc Testnet (local)", domain: null },
  { key: "base_sepolia", label: "Base Sepolia", domain: 6 },
  { key: "arbitrum_sepolia", label: "Arbitrum Sepolia", domain: 3 },
  { key: "ethereum_sepolia", label: "Ethereum Sepolia", domain: 0 },
  { key: "avalanche_fuji", label: "Avalanche Fuji", domain: 1 },
] as const;

/**
 * The four chains the Circle SCA wallet is created on in addition to ARC-TESTNET (same address as Arc). Keys match
 * CCTP_CHAINS above. `usdc` is Circle's published testnet USDC for that chain; RPC defaults are the chains' public
 * endpoints and can be overridden per chain with the NEXT_PUBLIC_*_RPC_URL vars (see .env.example). Verify both
 * against Circle's / each chain's docs before relying on them for anything but reads.
 */
export const CIRCLE_WALLET_CHAINS = [
  {
    key: "base_sepolia",
    circleBlockchain: "BASE-SEPOLIA",
    label: "Base Sepolia",
    chainId: 84532,
    rpcUrl: process.env.NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL || "https://sepolia.base.org",
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    explorerTxUrl: "https://sepolia.basescan.org/tx/",
  },
  {
    key: "ethereum_sepolia",
    circleBlockchain: "ETH-SEPOLIA",
    label: "Ethereum Sepolia",
    chainId: 11155111,
    rpcUrl: process.env.NEXT_PUBLIC_ETH_SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    explorerTxUrl: "https://sepolia.etherscan.io/tx/",
  },
  {
    key: "arbitrum_sepolia",
    circleBlockchain: "ARB-SEPOLIA",
    label: "Arbitrum Sepolia",
    chainId: 421614,
    rpcUrl: process.env.NEXT_PUBLIC_ARB_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc",
    usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    explorerTxUrl: "https://sepolia.arbiscan.io/tx/",
  },
  {
    key: "avalanche_fuji",
    circleBlockchain: "AVAX-FUJI",
    label: "Avalanche Fuji",
    chainId: 43113,
    rpcUrl: process.env.NEXT_PUBLIC_AVAX_FUJI_RPC_URL || "https://api.avax-test.network/ext/bc/C/rpc",
    usdc: "0x5425890298aed601595a70AB815c96711a31Bc65",
    explorerTxUrl: "https://testnet.snowtrace.io/tx/",
  },
] as const;

export type CircleWalletChain = (typeof CIRCLE_WALLET_CHAINS)[number];

/**
 * IMPORTANT: the wallets on these four chains do NOT share the Arc address — Circle created them as separate SCAs, so
 * each chain's address comes from the user's Circle wallet list (see hooks/useChainWallets.ts), never from the Arc address.
 */
/** Circle codes for the added chains, in the order they're requested. */
export const CIRCLE_ADDED_BLOCKCHAINS: string[] = CIRCLE_WALLET_CHAINS.map((c) => c.circleBlockchain);

/** Everything a new user's wallet is created on: Arc first, then the four above. */
export const CIRCLE_ALL_BLOCKCHAINS: string[] = ["ARC-TESTNET", ...CIRCLE_ADDED_BLOCKCHAINS];

/**
 * Gas Station policies live in the Circle console, not in this repo, so which chains have one is configuration:
 * NEXT_PUBLIC_GAS_STATION_CHAINS = comma-separated Circle codes that DO have a policy (e.g. "BASE-SEPOLIA"). Unset =
 * none known, so every added chain gets the note.
 */
export const GAS_NOT_SPONSORED_NOTE = "Gas not sponsored on this chain yet.";

export function gasNoteFor(circleBlockchain: string): string | null {
  const sponsored = (process.env.NEXT_PUBLIC_GAS_STATION_CHAINS || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  return sponsored.includes(circleBlockchain.toUpperCase()) ? null : GAS_NOT_SPONSORED_NOTE;
}

/**
 * Fiat currencies enabled at deploy time (see contracts/script/Deploy.s.sol).
 * The contract's `supportedFiatCurrencies` mapping is the source of truth on-chain —
 * this list mirrors it for the UI and can be extended by the owner via the admin
 * panel (Phase 4), which should also update this list or replace it with an
 * on-chain-driven fetch once an indexer is in place.
 */
export const FIAT_CURRENCIES = [
  { code: "NGN", label: "Nigerian Naira", flag: "🇳🇬" },
  { code: "PHP", label: "Philippine Peso", flag: "🇵🇭" },
  { code: "EUR", label: "Euro", flag: "🇪🇺" },
  { code: "USD", label: "US Dollar", flag: "🇺🇸" },
  { code: "KES", label: "Kenyan Shilling", flag: "🇰🇪" },
  { code: "GHS", label: "Ghanaian Cedi", flag: "🇬🇭" },
  { code: "GBP", label: "British Pound", flag: "🇬🇧" },
  { code: "VND", label: "Vietnamese Dong", flag: "🇻🇳" },
  { code: "BRL", label: "Brazilian Real", flag: "🇧🇷" },
  { code: "INR", label: "Indian Rupee", flag: "🇮🇳" },
  { code: "MYR", label: "Malaysian Ringgit", flag: "🇲🇾" },
  { code: "IDR", label: "Indonesian Rupiah", flag: "🇮🇩" },
  { code: "ZAR", label: "South African Rand", flag: "🇿🇦" },
] as const;

export type FiatCode = (typeof FIAT_CURRENCIES)[number]["code"];

/**
 * Broader currency list for the P2P screen's "Global Reference Rate" card —
 * intentionally wider than `FIAT_CURRENCIES` above (which mirrors what's
 * actually tradeable on-chain today). This list is a market-rate *guide*,
 * not a claim that every currency here has a live P2P offer — matches what
 * Frankfurter v2 actually supports (verified against frankfurter.dev/currencies).
 */
export const REFERENCE_CURRENCIES = [
  { code: "USD", label: "US Dollar", flag: "🇺🇸" },
  { code: "EUR", label: "Euro", flag: "🇪🇺" },
  { code: "GBP", label: "British Pound", flag: "🇬🇧" },
  { code: "NGN", label: "Nigerian Naira", flag: "🇳🇬" },
  { code: "GHS", label: "Ghanaian Cedi", flag: "🇬🇭" },
  { code: "KES", label: "Kenyan Shilling", flag: "🇰🇪" },
  { code: "ZAR", label: "South African Rand", flag: "🇿🇦" },
  { code: "PHP", label: "Philippine Peso", flag: "🇵🇭" },
  { code: "IDR", label: "Indonesian Rupiah", flag: "🇮🇩" },
  { code: "MYR", label: "Malaysian Ringgit", flag: "🇲🇾" },
  { code: "VND", label: "Vietnamese Đồng", flag: "🇻🇳" },
  { code: "INR", label: "Indian Rupee", flag: "🇮🇳" },
  { code: "BRL", label: "Brazilian Real", flag: "🇧🇷" },
  { code: "MXN", label: "Mexican Peso", flag: "🇲🇽" },
] as const;

export type ReferenceCurrencyCode = (typeof REFERENCE_CURRENCIES)[number]["code"];

/** Loosely grouped by region, for an optional region filter in the reference-rate card. */
export const REFERENCE_CURRENCY_REGIONS: Record<string, ReferenceCurrencyCode[]> = {
  "Major": ["USD", "EUR", "GBP"],
  "Africa": ["NGN", "GHS", "KES", "ZAR"],
  "Asia": ["PHP", "IDR", "MYR", "VND", "INR"],
  "Latin America": ["BRL", "MXN"],
};

/** Countries offered in the Top Up region selector (ISO 3166-1 alpha-2 codes, as Reloadly expects). */
export const AIRTIME_COUNTRIES = [
  { code: "NG", label: "Nigeria", flag: "🇳🇬" },
  { code: "PH", label: "Philippines", flag: "🇵🇭" },
  { code: "KE", label: "Kenya", flag: "🇰🇪" },
  { code: "GH", label: "Ghana", flag: "🇬🇭" },
  { code: "US", label: "United States", flag: "🇺🇸" },
  { code: "ML", label: "Mali", flag: "🇲🇱" },
] as const;

/** How many offer ids to probe when browsing — testnet-scale multicall, replaced by a subgraph later. */
export const OFFER_SCAN_LIMIT = 60;

/** Same idea for trades — see useTradeHistory.ts. */
export const TRADE_SCAN_LIMIT = 100;

export const NAV_ITEMS = [
  { key: "home", label: "Home", href: "/" },
  { key: "transfer", label: "Transfer", href: "/transfer" },
  { key: "p2p", label: "P2P", href: "/p2p" },
  { key: "airtime", label: "Top Up", href: "/topup" },
  { key: "profile", label: "Profile", href: "/profile" },
] as const;
