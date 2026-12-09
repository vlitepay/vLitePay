/**
 * Trust tier for a P2P merchant, derived only from numbers the app already has: the offer's completed-trade count and the average
 * rating from the shared on-chain scan. Nothing is invented: with too little history a merchant simply has no tier.
 */
export type TrustTier = "top" | "trusted";

export interface TrustBadge {
  tier: TrustTier;
  label: string;
}

const TOP_MIN_TRADES = 10;
const TOP_MIN_RATINGS = 3;
const TOP_MIN_AVERAGE = 4.8;
const TRUSTED_MIN_TRADES = 20;
const TRUSTED_MIN_AVERAGE = 4.3;

export function trustBadge(tradesCount: number, rating: { average: number; count: number } | null | undefined): TrustBadge | null {
  if (rating && rating.count >= TOP_MIN_RATINGS && rating.average >= TOP_MIN_AVERAGE && tradesCount >= TOP_MIN_TRADES) {
    return { tier: "top", label: "Top rated" };
  }
  // Experienced merchants with no poor ratings on record. A merchant with no ratings in the scan window still qualifies on volume.
  if (tradesCount >= TRUSTED_MIN_TRADES && (!rating || rating.average >= TRUSTED_MIN_AVERAGE)) {
    return { tier: "trusted", label: "Trusted" };
  }
  return null;
}
