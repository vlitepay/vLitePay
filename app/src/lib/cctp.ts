"use client";

/**
 * CCTP domain IDs — matches lib/constants.ts's CCTP_CHAINS exactly (Arc's
 * own domain, 26, added here since CCTP_CHAINS only lists destinations).
 * Verified against Circle's own docs (their Arc-specific quickstart uses
 * domain 26 explicitly): https://developers.circle.com/cctp/quickstarts/transfer-usdc-ethereum-to-arc
 */
export const CCTP_DOMAIN = {
  ethereum: 0,
  avalanche: 1, // Fuji testnet
  arbitrum: 3,
  base: 6,
  arc: 26,
} as const;

export type CctpDomainId = (typeof CCTP_DOMAIN)[keyof typeof CCTP_DOMAIN];

/**
 * CCTP V2 MessageTransmitterV2 on Arc Testnet (domain 26) — receiveMessage here mints inbound USDC. Same address Circle's Arc docs
 * list (https://docs.arc.network/arc/references/contract-addresses); override per environment with
 * NEXT_PUBLIC_ARC_MESSAGE_TRANSMITTER_ADDRESS. (TokenMessengerV2 is ARC_CCTP_TOKEN_MESSENGER in lib/constants.ts — the same
 * address on every CCTP V2 testnet chain.)
 */
export const ARC_MESSAGE_TRANSMITTER_V2 = (process.env.NEXT_PUBLIC_ARC_MESSAGE_TRANSMITTER_ADDRESS ||
  "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275") as `0x${string}`;

/** Per-destination-domain explorer base — used to build a "view mint on {chain}" link once we have a destination tx hash. */
const DESTINATION_EXPLORER_BASE: Record<number, string> = {
  [CCTP_DOMAIN.ethereum]: "https://sepolia.etherscan.io",
  [CCTP_DOMAIN.avalanche]: "https://testnet.snowtrace.io",
  [CCTP_DOMAIN.arbitrum]: "https://sepolia.arbiscan.io",
  [CCTP_DOMAIN.base]: "https://sepolia.basescan.org",
};

export function destinationExplorerTxUrl(domain: number, txHash: string): string | null {
  const base = DESTINATION_EXPLORER_BASE[domain];
  return base ? `${base}/tx/${txHash}` : null;
}

const IRIS_API_BASE = process.env.NEXT_PUBLIC_IRIS_API_URL || "https://iris-api-sandbox.circle.com";

export interface CctpFeeQuote {
  finalityThreshold: number;
  minimumFee: number;
  forwardFee?: { low: number; med: number; high: number };
}

/**
 * GET /v2/burn/USDC/fees/{source}/{dest}?forward=true — public, no API key
 * required. Returns an array with one entry per finality tier Circle
 * currently offers for this source/destination pair (fast=1000,
 * standard=2000) — an EMPTY array/response is Iris genuinely having
 * nothing for this domain pair right now (seen historically for newer
 * domains like Arc's 26), not an error to paper over. Callers must treat
 * that as "don't fake a quote," per the brief.
 */
export async function fetchCctpFeeQuotes(
  sourceDomain: number,
  destDomain: number,
  forward: boolean
): Promise<CctpFeeQuote[] | null> {
  try {
    const url = `${IRIS_API_BASE}/v2/burn/USDC/fees/${sourceDomain}/${destDomain}${forward ? "?forward=true" : ""}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) return null; // Iris empty — see above
    return data as CctpFeeQuote[];
  } catch {
    return null; // network error — same "don't fake it" treatment as an empty response
  }
}

/** Prefers the FAST (1000) tier if Circle actually returned one for this pair; otherwise the STANDARD (2000) tier. Matches "Arc as source Fast is N/A; if Fast fails use standard/forward quote." */
export function pickBestFeeQuote(quotes: CctpFeeQuote[]): CctpFeeQuote {
  return quotes.find((q) => q.finalityThreshold === 1000) ?? quotes.find((q) => q.finalityThreshold === 2000) ?? quotes[0];
}

export type CctpMessageStatus = "pending" | "complete" | "iris_empty" | "error";

export interface CctpMessageStatusResult {
  status: CctpMessageStatus;
  message?: string;
  attestation?: string;
  /** Minor units (USDC, 6 decimals) that will actually be minted: burned amount − the CCTP fee Circle executed. Only when Iris decodes it. */
  mintedUnits?: string;
}

/**
 * Circle quotes `minimumFee` in basis points and it can be FRACTIONAL (e.g. 1.3 on Base / Arbitrum). BigInt(1.3) throws
 * "The number 1.3 cannot be converted to a BigInt because it is not an integer", so a bps value is never passed to BigInt directly:
 * it is scaled to integer thousandths of a bp and the division rounds UP, so a fee ceiling can never undershoot the quote.
 * Integer bps give exactly floor-or-ceil of amount * bps / 10_000 (ceil for any remainder).
 */
export function cctpFeeFromBps(amountUnits: bigint, bps: number | string): bigint {
  const n = Number(bps);
  if (!Number.isFinite(n) || n <= 0) return 0n;
  const thousandthsOfBps = BigInt(Math.ceil(n * 1000));
  const divisor = 10_000_000n; // 10_000 (bps → fraction) × 1_000 (thousandths)
  return (amountUnits * thousandthsOfBps + divisor - 1n) / divisor;
}

/**
 * GET /v2/messages/{sourceDomain}?transactionHash=... — also public, no API
 * key. Used both to know when a Forwarding Service burn has been picked up
 * by Circle (status alone, no relay needed) and, for the plain-burn
 * fallback, to get the message+attestation the server relayer needs.
 */
export async function fetchCctpMessageStatus(sourceDomain: number, burnTxHash: string): Promise<CctpMessageStatusResult> {
  try {
    const url = `${IRIS_API_BASE}/v2/messages/${sourceDomain}?transactionHash=${burnTxHash}`;
    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return { status: "error" };
    const data = await res.json();
    const entries = Array.isArray(data?.messages) ? data.messages : Array.isArray(data) ? data : [];
    if (entries.length === 0) return { status: "iris_empty" };

    const entry = entries[0];
    const rawStatus = String(entry?.status ?? "").toLowerCase();
    if (rawStatus === "complete" && entry?.attestation) {
      // Decoded body (when Iris provides it): amount burned and the fee Circle executed → what actually lands on Arc.
      const body = entry?.decodedMessage?.decodedMessageBody;
      const whole = /^\d+$/;
      const mintedUnits =
        whole.test(String(body?.amount ?? "")) && whole.test(String(body?.feeExecuted ?? "0"))
          ? (BigInt(body.amount) - BigInt(body.feeExecuted ?? "0")).toString()
          : undefined;
      return { status: "complete", message: entry.message, attestation: entry.attestation, mintedUnits };
    }
    return { status: "pending" };
  } catch {
    return { status: "error" };
  }
}
