/**
 * Arc RPC in one place (no "server-only": the client reads its half too).
 *
 *  - Server code uses ARC_RPC_URL.
 *  - Browser code uses NEXT_PUBLIC_ARC_RPC_URL.
 *  They are meant to hold the SAME value; deployments set both. Neither side
 *  hardcodes an endpoint — ARC_RPC_DEFAULT is only what you get when neither
 *  env var is set (Arc's official testnet HTTP endpoint). The previous,
 *  browned-out public host is not referenced anywhere.
 */
export const ARC_RPC_DEFAULT = "https://rpc.testnet.arc.io";

/** Browser RPC. `process.env.NEXT_PUBLIC_*` must be referenced literally for Next to inline it. */
export const ARC_RPC_URL_CLIENT: string = process.env.NEXT_PUBLIC_ARC_RPC_URL || ARC_RPC_DEFAULT;

/** Server RPC: ARC_RPC_URL, same value as the client one (falls back to it, then to the default). */
export function arcRpcUrlServer(): string {
  return process.env.ARC_RPC_URL || process.env.NEXT_PUBLIC_ARC_RPC_URL || ARC_RPC_DEFAULT;
}

export const ARC_BUSY_MESSAGE = "Arc is busy. Try again.";

/**
 * True when a Swap/Earn error is really the RPC failing, not a bad token.
 * The App Kit reads `decimals()` over RPC before it quotes or deposits, and
 * reports a failed read as "Failed to read decimals() from <address>. Ensure
 * this is a valid ERC-20 contract address." That includes 0x3600…0000 —
 * which is Arc USDC, a valid token — so a decimals() failure is NEVER read
 * as a missing token; it is an RPC failure and is shown as ARC_BUSY_MESSAGE
 * (the raw line is never shown).
 */
export function isArcRpcFailure(message: string): boolean {
  return /decimals\(\)|rpc endpoint error|http request failed|failed to fetch|fetch failed|rate.?limit|too many requests|\b429\b|\b503\b|brownout|econnreset|enotfound|etimedout|timed? ?out/i.test(
    message
  );
}
