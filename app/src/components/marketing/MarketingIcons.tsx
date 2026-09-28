/**
 * Custom marketing icons — created only where lucide-react doesn't
 * already have a matching single icon (Send/Smartphone/ArrowLeftRight are
 * reused directly from lucide-react instead, in
 * MarketingPhotoCarousel.tsx and the marketing page). Same prop shape as
 * lucide icons (size/className) so they drop into the same `<Icon
 * size={24} className="text-vlite-cyan" />` call sites interchangeably.
 * Stroke-only, no fills, rounded caps, no brand marks — matches the
 * app's existing icon style throughout (see e.g. BottomNav.tsx's icon set).
 */
interface MarketingIconProps {
  size?: number;
  className?: string;
}

/** P2P / escrow — a padlock with two small release arrows, since neither concept alone (Lock, Repeat) reads as "escrow" on its own. */
export function EscrowIcon({ size = 24, className }: MarketingIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      <rect x="7" y="10.5" width="10" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      <path d="M9 10.5V8a3 3 0 0 1 6 0v2.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M3.5 8.5a4.5 4.5 0 0 1 4-4.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M6.2 2.7l1.3 1.3-1.7.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20.5 15.5a4.5 4.5 0 0 1-4 4.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M17.8 21.3l-1.3-1.3 1.7-.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Local cash — a banknote in front of a small building, for the Ramp section (bank payout / on-ramp). */
export function LocalCashIcon({ size = 24, className }: MarketingIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      <path d="M15.5 11.5V4.5l3.5-2 3.5 2v7" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M13.5 11.5h9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M17.5 8.5v3M20.5 8.5v3" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="2" y="13" width="13" height="7.5" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="8.5" cy="16.75" r="1.5" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

/** Earn / vault — simple stacked coins. */
export function VaultIcon({ size = 24, className }: MarketingIconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} xmlns="http://www.w3.org/2000/svg">
      <ellipse cx="12" cy="17" rx="8" ry="3" stroke="currentColor" strokeWidth="1.75" />
      <path d="M4 17v-3.5c0-1.66 3.58-3 8-3s8 1.34 8 3V17" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <ellipse cx="12" cy="10.5" rx="8" ry="3" stroke="currentColor" strokeWidth="1.75" />
      <path d="M4 10.5V7c0-1.66 3.58-3 8-3s8 1.34 8 3v3.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <ellipse cx="12" cy="4" rx="8" ry="3" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}
