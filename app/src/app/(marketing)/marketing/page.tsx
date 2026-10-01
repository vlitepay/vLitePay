import type { Metadata } from "next";
import Image from "next/image";
import { BrandMark } from "@/components/BrandMark";
import { BrandWordmark } from "@/components/BrandWordmark";
import { TokenIcon } from "@/components/TokenIcon";
import { MarketingPhotoCarousel } from "@/components/marketing/MarketingPhotoCarousel";
import { LocalCashIcon } from "@/components/marketing/MarketingIcons";
import type { TokenSymbol } from "@/lib/constants";

/**
 * The public marketing landing — served at vlitepay.com / www.vlitepay.com
 * (see src/middleware.ts, which rewrites "/" on those hosts to this route;
 * app.vlitepay.com and localhost never hit this rewrite and keep getting
 * the real app at "/"). Deliberately outside the (app) route group's
 * layout — no Providers, no AuthGate, no Header, no BottomNav, no wallet
 * or Circle code loads on this page at all.
 *
 * Rebuilt as full-width sections (no more horizontally-peeking snap
 * cards): a full-bleed photo hero (move.webp, dark veil, mark/wordmark/
 * H1/sub/CTA on top) → token row → five full-width alternating photo/text
 * rows (MarketingPhotoCarousel.tsx) → ramp → trust → footer. The hero
 * sits outside <main>'s max-w-3xl/px-6 container so it's genuinely
 * edge-to-edge; every section after it is back inside that container.
 *
 * Overrides the root layout's app-wide <title>/<description> for this one
 * route only (Next.js merges nested metadata over the root's) — the real
 * app's own metadata in layout.tsx is untouched.
 */
export const metadata: Metadata = {
  title: "vLitePay — Your money. Local rails. One wallet.",
  description: "Pay a username. Trade USDC for local cash in escrow. Top up airtime and bills from the same balance.",
};

// Same defaults as store/useSupportConfigStore.ts (support@vlitepay.com,
// x.com/vlitepay) — hardcoded here rather than imported, since that's a
// persisted, admin-editable client store meant for the logged-in Support
// page, and this page stays a plain server component with no client-side
// store/hydration at all.
const SUPPORT_EMAIL = "support@vlitepay.com";
const X_URL = "https://x.com/vlitepay";
const REQUEST_ACCESS_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("vLitePay access")}`;

// Same USDC/EURC/cirBTC files (and the same shared TokenIcon component)
// Home and Swap already render — no new token art, reused as-is.
const TOKEN_ORDER: TokenSymbol[] = ["USDC", "EURC", "cirBTC"];

export default function MarketingLandingPage() {
  return (
    <>
      {/* 1. Hero — full-bleed photo, dark veil so the type reads. Token row stays below, outside this photo. */}
      <section className="relative w-full h-[75vh] min-h-[520px] overflow-hidden">
        <Image src="/marketing/move.webp" alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-black/55" aria-hidden />
        <div className="relative z-10 flex h-full flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <BrandMark size={56} />
            <BrandWordmark size="text-2xl md:text-3xl" tone="white" />
          </div>

          <div className="max-w-xl space-y-3">
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-white">
              Your money. Local rails. One wallet.
            </h1>
            <p className="text-base md:text-lg text-white/80">
              Pay a username. Trade USDC for local cash in escrow. Top up airtime and bills from the same balance.
            </p>
          </div>

          <a href={REQUEST_ACCESS_HREF} className="btn-vlite-primary">
            Request access
          </a>
        </div>
      </section>

      <main className="flex-1 mx-auto w-full max-w-3xl px-6 py-16 md:py-24 space-y-20">
        {/* 2. Token row */}
        <section aria-label="Supported tokens" className="flex items-center justify-center gap-8">
          {TOKEN_ORDER.map((symbol) => (
            <div key={symbol} className="flex items-center gap-2">
              <TokenIcon symbol={symbol} size={28} />
              <span className="text-sm font-semibold text-ink-muted">{symbol}</span>
            </div>
          ))}
        </section>

        {/* 3. Five full-width alternating photo/text rows */}
        <section aria-label="vLitePay in action">
          <MarketingPhotoCarousel />
        </section>

        {/* 4. Ramp — P2P already covers on/off-ramp; direct bank payout and card/bank on-ramp are the only things marked "Coming" */}
        <section className="glass-panel p-6 flex items-center gap-4">
          <LocalCashIcon size={28} className="text-vlite-cyan shrink-0" />
          <p className="text-sm md:text-base text-ink-muted">
            Bank payout and Onramp{" "}
            <span className="ml-1 inline-flex items-center rounded-full bg-white/40 dark:bg-white/5 px-2 py-0.5 align-middle text-xs font-semibold text-ink-muted">
              Coming
            </span>
          </p>
        </section>

        {/* 5. Trust */}
        <section className="text-center max-w-lg mx-auto">
          <p className="text-sm text-ink-muted">
            vLitePay is a technology platform, not a bank. Funds move on public stablecoin rails. You stay in control
            of your wallet.
          </p>
        </section>
      </main>

      {/* Footer — X + Request access */}
      <footer className="mx-auto w-full max-w-3xl px-6 py-8 flex items-center justify-center gap-6 text-sm text-ink-muted">
        <a href={X_URL} target="_blank" rel="noreferrer" className="hover:text-ink-light dark:hover:text-ink-dark transition-colors">
          X
        </a>
        <a href={REQUEST_ACCESS_HREF} className="hover:text-ink-light dark:hover:text-ink-dark transition-colors">
          Request access
        </a>
      </footer>
    </>
  );
}
