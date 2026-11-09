import { TOKENS } from "@/lib/constants";

/**
 * Every icon the app UI draws from /public, in one list so they can all be preloaded with the page
 * (see components/PublicIconPreload.tsx). Paths are the exact ones the components render — no files
 * were renamed or changed. Token logos come straight from TOKENS so this can't drift from TokenIcon.
 */
export const PUBLIC_ICON_PATHS: readonly string[] = [
  "/brand/vlitepay-mark.png",
  ...Object.values(TOKENS).map((t) => t.iconSrc),
  "/chains/arc.svg",
  "/chains/base.png",
  "/chains/arbitrum.svg",
  "/chains/ethereum.svg",
  "/chains/avalanche.svg",
  "/icons/transfer/send.webp",
  "/icons/transfer/other-chains.webp",
  "/icons/transfer/deposit.webp",
  "/icons/transfer/swap.webp",
  "/icons/transfer/earn.webp",
  "/icons/transfer/p2p.webp",
  "/icons/transfer/buy-card.webp",
  "/icons/transfer/cashout.webp",
  "/icons/transfer/username.webp",
  "/icons/transfer/topup.webp",
];
