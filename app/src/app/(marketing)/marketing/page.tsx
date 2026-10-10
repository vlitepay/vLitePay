import type { Metadata } from "next";
import Image from "next/image";
import { BrandMark } from "@/components/BrandMark";
import { BrandWordmark } from "@/components/BrandWordmark";
import { TokenIcon } from "@/components/TokenIcon";
import { MarketingPhotoCarousel } from "@/components/marketing/MarketingPhotoCarousel";
import { LocalCashIcon } from "@/components/marketing/MarketingIcons";
import { XIcon, TelegramIcon } from "@/components/marketing/MarketingSocialIcons";
import { Instagram, Mail } from "lucide-react";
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
  description: "Pay a username. Trade USDC for local cash in escrow. Top up airtime and data from the same balance.",
};

// Same defaults as store/useSupportConfigStore.ts (support@vlitepay.com,
// x.com/vlitepay) — hardcoded here rather than imported, since that's a
// persisted, admin-editable client store meant for the logged-in Support
// page, and this page stays a plain server component with no client-side
// store/hydration at all.
const SUPPORT_EMAIL = "support@vlitepay.com";
const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;
const REQUEST_ACCESS_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("vLitePay access")}`;

// Same USDC/EURC/cirBTC files (and the same shared TokenIcon component)
// Home and Swap already render — no new token art, reused as-is.
const TOKEN_ORDER: TokenSymbol[] = ["USDC", "EURC", "cirBTC"];

// The word under the headline. Shown one at a time (slowly) — or all three, still, when the phone asks for less motion.
const ROTATING_WORDS = ["Send", "Trade", "Top up"] as const;

const FAQ: { q: string; a: string }[] = [
  { q: "Who holds the balance?", a: "You do. vLitePay never takes the keys." },
  {
    q: "Who pays the cash in a trade?",
    a: "The merchant does. vLitePay only locks the crypto until that trade is finished.",
  },
  {
    q: "Can a payment be reversed?",
    a: "No. Once it confirms, a wrong name or a wrong address is your loss.",
  },
  {
    q: "What does a top-up need?",
    a: "The phone number and the network. A gift card will need the product and where it should be delivered. vLitePay does not keep a bank account.",
  },
  {
    q: "Can the rate on Earn change?",
    a: "Yes. It is optional, and the figure on the card is not a promise.",
  },
  { q: "Is cash-out to a bank open?", a: "Not yet. The page will say when it is." },
];

const FOOTER_COLUMNS: { title: string; links: { label: string; href: string }[] }[] = [
  {
    title: "Company",
    links: [
      { label: "About", href: "#about" },
      { label: "Contact", href: SUPPORT_MAILTO },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Terms", href: "/terms" },
      { label: "Privacy", href: "/privacy" },
    ],
  },
  { title: "Support", links: [{ label: "Email Support", href: SUPPORT_MAILTO }] },
];

const SOCIAL_LINKS = [
  { label: "X", href: "https://x.com/vlitepay", Icon: XIcon, external: true },
  { label: "Telegram", href: "https://t.me/vLitePay", Icon: TelegramIcon, external: true },
  { label: "Instagram", href: "https://www.instagram.com/vlitepay", Icon: Instagram, external: true },
  { label: "Email", href: SUPPORT_MAILTO, Icon: Mail, external: false },
] as const;

export default function MarketingLandingPage() {
  return (
    <>
      {/* Page-wide cyan→lilac wash, drifting slowly (static under reduced motion) — see .marketing-wash-drift in globals.css */}
      <div aria-hidden className="marketing-wash-drift pointer-events-none fixed inset-[-20%] -z-10" />

      {/* 1. Hero — full-bleed photo, dark veil so the type reads. Token row stays below, outside this photo. */}
      <section className="relative w-full h-[75vh] min-h-[520px] overflow-hidden">
        <Image src="/marketing/move.webp" alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-black/55" aria-hidden />
        <div className="relative z-10 flex h-full flex-col items-center justify-center gap-6 px-6 text-center">
          <div className="flex flex-col items-center gap-3">
            <BrandMark size={56} />
            <BrandWordmark size="text-2xl md:text-3xl" tone="cyan" />
          </div>

          <div className="max-w-xl space-y-3">
            <h1 className="font-display text-3xl md:text-4xl font-bold tracking-tight text-white">
              Your money. Local rails. One wallet.
            </h1>
            <p className="marketing-words font-display text-2xl md:text-3xl font-semibold text-vlite-cyan">
              {ROTATING_WORDS.map((word) => (
                <span key={word} className="marketing-word">
                  {word}
                </span>
              ))}
            </p>
            <p className="text-base md:text-lg text-white/80">
              Pay a username. Trade USDC for local cash in escrow. Top up airtime and data from the same balance.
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
            Bank cash-out —{" "}
            <span className="ml-1 inline-flex items-center rounded-full bg-white/40 dark:bg-white/5 px-2 py-0.5 align-middle text-xs font-semibold text-ink-muted">
              Coming
            </span>
            .
          </p>
        </section>

        {/* 5. About */}
        <section id="about" className="scroll-mt-8 space-y-3">
          <h2 className="font-display text-2xl font-semibold">About</h2>
          <p className="text-sm md:text-base text-ink-muted">
            vLitePay is a non-custodial wallet for USDC, EURC, and cirBTC. Pay a username, trade local cash in escrow,
            and buy airtime, data, and bills from the same balance. Gift cards are next. Bank payout and on-ramp are
            not live. vLitePay does not hold the funds and is not a bank.
          </p>
        </section>

        {/* 6. FAQ */}
        <section aria-label="Questions" className="space-y-3">
          <h2 className="font-display text-2xl font-semibold">Questions</h2>
          <div className="space-y-2">
            {FAQ.map((item) => (
              <details key={item.q} className="glass-panel group p-4">
                <summary className="cursor-pointer list-none text-sm md:text-base font-semibold flex items-center justify-between gap-3">
                  {item.q}
                  <span aria-hidden className="text-ink-muted transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-2 text-sm text-ink-muted">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 7. Trust */}
        <section className="text-center max-w-lg mx-auto">
          <p className="text-sm text-ink-muted">
            vLitePay is a technology platform, not a bank. Funds move on public stablecoin rails. You stay in control
            of your wallet.
          </p>
        </section>
      </main>

      {/* Footer — three columns on desktop, stacked on a phone */}
      <footer className="mx-auto w-full max-w-3xl px-6 py-10 space-y-8 border-t border-white/10">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title} className="space-y-3">
              <h3 className="text-sm font-semibold">{col.title}</h3>
              <ul className="space-y-2 text-sm text-ink-muted">
                {col.links.map((link) => (
                  <li key={link.label}>
                    <a href={link.href} className="hover:text-ink-light dark:hover:text-ink-dark transition-colors">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <p className="text-xs text-ink-muted">© 2026 vLitePay. A technology platform, not a bank.</p>
          <div className="flex items-center gap-3">
            {SOCIAL_LINKS.map(({ label, href, Icon, external }) => (
              <a
                key={label}
                href={href}
                aria-label={label}
                {...(external ? { target: "_blank", rel: "noreferrer" } : {})}
                className="glass-panel-flush h-10 w-10 rounded-full flex items-center justify-center text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors"
              >
                <Icon size={18} />
              </a>
            ))}
          </div>
        </div>
      </footer>
    </>
  );
}
