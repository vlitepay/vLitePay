import type { Metadata } from "next";
import { Send, Repeat, Smartphone, ArrowLeftRight, TrendingUp } from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { BrandWordmark } from "@/components/BrandWordmark";
import { TokenIcon } from "@/components/TokenIcon";
import { MarketingPhotoCarousel } from "@/components/marketing/MarketingPhotoCarousel";
import type { TokenSymbol } from "@/lib/constants";

/**
 * The public marketing landing — served at vlitepay.com / www.vlitepay.com
 * (see src/middleware.ts, which rewrites "/" on those hosts to this route;
 * app.vlitepay.com and localhost never hit this rewrite and keep getting
 * the real app at "/"). Deliberately outside the (app) route group's
 * layout — no Providers, no AuthGate, no Header, no BottomNav, no wallet
 * or Circle code loads on this page at all. One story, one page: hero →
 * what you can do → on/off-ramp → trust → footer.
 *
 * Overrides the root layout's app-wide <title>/<description> for this one
 * route only (Next.js merges nested metadata over the root's) — the real
 * app's own metadata in layout.tsx is untouched.
 */
export const metadata: Metadata = {
  title: "vLitePay — Send, trade, and top up with stablecoins",
  description: "Send, trade, and top up from one wallet. Tag a username — you don't need a long address.",
};

// Same defaults as store/useSupportConfigStore.ts (support@vlitepay.com,
// x.com/vlitepay) — hardcoded here rather than imported, since that's a
// persisted, admin-editable client store meant for the logged-in Support
// page, and this page stays a plain server component with no client-side
// store/hydration at all.
const SUPPORT_EMAIL = "support@vlitepay.com";
const X_URL = "https://x.com/vlitepay";
const REQUEST_ACCESS_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("vLitePay access")}`;

const FEATURES = [
  {
    id: "send",
    label: "Send",
    icon: Send,
    blurb: "Pay a username or an address. Same-chain, or USDC across chains with CCTP.",
    tokenRow: "plain",
  },
  { id: "p2p", label: "P2P", icon: Repeat, blurb: "Escrow buy and sell offers with merchants. Timers, ratings, disputes, mini-chat.", tokenRow: null },
  {
    id: "topup",
    label: "Top Up",
    icon: Smartphone,
    blurb: "Airtime, data, and bills from the wallet you already hold.",
    tokenRow: null,
  },
  {
    id: "swap",
    label: "Swap",
    icon: ArrowLeftRight,
    blurb: "USDC ↔ EURC ↔ cirBTC without leaving the app.",
    tokenRow: "corridor",
  },
  { id: "earn", label: "Earn", icon: TrendingUp, blurb: "Put stablecoins to work. More products as they go live.", tokenRow: null },
] as const;

// Same USDC/EURC/cirBTC files (and the same shared TokenIcon component)
// Home and Swap already render — no new token art, reused as-is.
const TOKEN_ORDER: TokenSymbol[] = ["USDC", "EURC", "cirBTC"];

function TokenRow({ withArrows }: { withArrows: boolean }) {
  return (
    <div className="flex items-center gap-1.5 pt-1" aria-hidden={!withArrows}>
      {TOKEN_ORDER.map((symbol, i) => (
        <span key={symbol} className="flex items-center gap-1.5">
          {withArrows && i > 0 && <span className="text-ink-muted/50 text-xs">↔</span>}
          <TokenIcon symbol={symbol} size={20} />
        </span>
      ))}
    </div>
  );
}

export default function MarketingLandingPage() {
  return (
    <>
      <main className="flex-1 mx-auto w-full max-w-3xl px-6 py-16 md:py-24 space-y-20">
        {/* 1. Hero — wash lives on the panel only, not the page */}
        <section className="space-y-8 text-center">
          <div className="glass-panel marketing-hero-wash relative overflow-hidden inline-flex flex-col items-center gap-3 px-10 py-8 mx-auto">
            <BrandMark size={56} />
            <BrandWordmark size="text-2xl md:text-3xl" />
          </div>

          <div className="space-y-4 max-w-xl mx-auto">
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-ink-light dark:text-ink-dark">
              Send, trade, and top up with stablecoins.
            </h1>
            <p className="text-base md:text-lg text-ink-muted">
              Send, trade, and top up from one wallet. Tag a username — you don&apos;t need a long address.
            </p>
          </div>

          <a href={REQUEST_ACCESS_HREF} className="btn-vlite-primary">
            Request access
          </a>
        </section>

        {/* 2. What you can do — horizontal swipe cards, CSS-only */}
        <section aria-label="What you can do on vLitePay" className="space-y-4">
          <div className="flex gap-4 overflow-x-auto snap-x snap-mandatory motion-safe:scroll-smooth motion-reduce:scroll-auto pb-2 -mx-6 px-6">
            {FEATURES.map(({ id, label, icon: Icon, blurb, tokenRow }) => (
              <div key={id} id={`feature-${id}`} className="glass-panel snap-center shrink-0 w-64 p-6 space-y-3 scroll-mt-4">
                <Icon size={24} className="text-vlite-cyan" />
                <h3 className="font-display text-lg font-semibold">{label}</h3>
                <p className="text-sm text-ink-muted">{blurb}</p>
                {tokenRow && <TokenRow withArrows={tokenRow === "corridor"} />}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-center gap-2">
            {FEATURES.map(({ id, label }) => (
              <a
                key={id}
                href={`#feature-${id}`}
                aria-label={`Jump to ${label}`}
                className="h-1.5 w-1.5 rounded-full bg-ink-muted/30 hover:bg-ink-muted/60 transition-colors"
              />
            ))}
          </div>
        </section>

        {/* 2.5 Photo carousel — full-width, auto-advancing, right after the cards */}
        <section aria-label="vLitePay in action">
          <MarketingPhotoCarousel />
        </section>

        {/* 3. On-ramp / in-app / off-ramp — P2P covers on/off-ramp today; direct bank cash-out and on-ramp are the only things marked "Coming" */}
        <section className="glass-panel p-6 text-center">
          <p className="text-sm md:text-base text-ink-muted">
            On-ramp and off-ramp today through P2P trading with merchants. Direct bank cash-out and Onramp{" "}
            <span className="ml-1 inline-flex items-center rounded-full bg-white/40 dark:bg-white/5 px-2 py-0.5 align-middle text-xs font-semibold text-ink-muted">
              Coming
            </span>
          </p>
        </section>

        {/* 4. Trust */}
        <section className="text-center max-w-lg mx-auto">
          <p className="text-sm text-ink-muted">
            vLitePay is a technology platform, not a bank. Funds move on public stablecoin rails, and you&apos;re
            always in control of your own wallet.
          </p>
        </section>
      </main>

      {/* 5. Footer — X + Request access only */}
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
