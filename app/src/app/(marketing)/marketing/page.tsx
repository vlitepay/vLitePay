import type { Metadata } from "next";
import Image from "next/image";
import { BrandMark } from "@/components/BrandMark";
import { TokenIcon } from "@/components/TokenIcon";
import { MarketingPhotoCarousel } from "@/components/marketing/MarketingPhotoCarousel";
import { XIcon, TelegramIcon } from "@/components/marketing/MarketingSocialIcons";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { HowItWorks, EverydayExtras, FinalCta } from "@/components/marketing/MarketingSections";
import { Instagram, Mail, ShieldCheck, Zap, Handshake, WalletCards } from "lucide-react";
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
const SITE_TITLE = "vLitePay: Your money. Local rails. One wallet.";
const SITE_DESCRIPTION =
  "Pay a username. Buy USDC with card. Trade USDC for local cash in escrow. Top up airtime and data from the same balance.";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  keywords: ["USDC", "stablecoin wallet", "P2P escrow", "airtime top up", "Arc", "Circle", "Africa payments"],
  openGraph: {
    type: "website",
    siteName: "vLitePay",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [{ url: "/marketing/move.webp", alt: "vLitePay" }],
  },
  twitter: { card: "summary_large_image", title: SITE_TITLE, description: SITE_DESCRIPTION, images: ["/marketing/move.webp"] },
};

// Same defaults as store/useSupportConfigStore.ts (support@vlitepay.com,
// x.com/vlitepay) — hardcoded here rather than imported, since that's a
// persisted, admin-editable client store meant for the logged-in Support
// page, and this page stays a plain server component with no client-side
// store/hydration at all.
const SUPPORT_EMAIL = "support@vlitepay.com";
const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;
const APP_HREF = "https://app.vlitepay.com";
const REQUEST_ACCESS_HREF = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("vLitePay access")}`;

// Same USDC/EURC/cirBTC files (and the same shared TokenIcon component)
// Home and Swap already render — no new token art, reused as-is.
const TOKEN_ORDER: TokenSymbol[] = ["USDC", "EURC", "cirBTC"];

// The word under the headline. Shown one at a time (slowly) — or all three, still, when the phone asks for less motion.
// Honest, checkable claims shown under the hero buttons.
const TRUST_PILLS = [
  { label: "Non-custodial", Icon: WalletCards },
  { label: "USDC as gas on Arc", Icon: Zap },
  { label: "Escrow-protected trades", Icon: ShieldCheck },
  { label: "Real merchants, real ratings", Icon: Handshake },
] as const;

const ROTATING_WORDS = ["Send", "Trade", "Top up"] as const;

const FAQ: { q: string; a: string }[] = [
  { q: "Who holds the balance?", a: "You do. vLitePay never takes the keys." },
  {
    q: "Who pays the cash in a trade?",
    a: "The merchant/buyer does. vLitePay only locks the crypto until that trade is finished.",
  },
  {
    q: "Can a payment be reversed?",
    a: "No. Once it confirms, a wrong name or a wrong address is your loss.",
  },
  {
    q: "What does a top-up need?",
    a: "The phone number and the network. vLitePay does not keep a bank account.",
  },
  {
    q: "Can the rate on Earn change?",
    a: "Yes. It is optional, and the figure on the card is not a promise.",
  },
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

      <MarketingNav appHref={APP_HREF} contactHref={SUPPORT_MAILTO} />
      <span id="top" />

      {/* 1. Hero — full-bleed photo, dark veil so the type reads. Token row stays below, outside this photo. */}
      <section className="relative w-full min-h-[82vh] overflow-hidden">
        <Image src="/marketing/move.webp" alt="" fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/50 to-black/75" aria-hidden />
        <div className="relative z-10 flex min-h-[82vh] flex-col items-center justify-center gap-6 px-6 py-16 text-center">
          <div className="flex flex-col items-center gap-3">
            <BrandMark size={64} withHalo />
            <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur">
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-60 animate-ping motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-success" />
              </span>
              Live on Arc Testnet
            </span>
          </div>

          <div className="max-w-xl space-y-3">
            <h1 className="font-display text-4xl md:text-6xl font-extrabold tracking-[-0.03em] text-white text-balance">
              Your money. Local rails.{" "}
              <span className="bg-gradient-to-r from-vlite-cyan to-violet-300 bg-clip-text text-transparent">One wallet.</span>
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

          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <a href={APP_HREF} className="btn-vlite-primary min-h-[52px] px-8 text-base">
              Launch app
            </a>
            <a
              href={REQUEST_ACCESS_HREF}
              className="inline-flex min-h-[52px] items-center justify-center rounded-2xl border border-white/30 px-8 text-base font-semibold text-white transition-colors hover:bg-white/10"
            >
              Request access
            </a>
          </div>

          <ul className="flex max-w-xl flex-wrap items-center justify-center gap-2" aria-label="Highlights">
            {TRUST_PILLS.map(({ label, Icon }) => (
              <li key={label} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-white/90 backdrop-blur">
                <Icon size={13} aria-hidden /> {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <main className="flex-1 mx-auto w-full max-w-3xl px-6 py-16 md:py-24 space-y-20">
        {/* 2. Token row */}
        <section aria-label="Supported tokens" className="flex flex-col items-center gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.1em] text-ink-muted">Works with</p>
          <div className="flex items-center justify-center gap-8">
          {TOKEN_ORDER.map((symbol) => (
            <div key={symbol} className="flex items-center gap-2">
              <TokenIcon symbol={symbol} size={28} />
              <span className="text-sm font-semibold text-ink-muted">{symbol}</span>
            </div>
          ))}
          </div>
        </section>

        <HowItWorks />

        {/* 3. Five full-width alternating photo/text rows */}
        <section aria-label="vLitePay in action">
          <MarketingPhotoCarousel />
        </section>

        <EverydayExtras />

        {/* 5. About */}
        <section id="about" className="scroll-mt-8 space-y-3">
          <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight">About</h2>
          <p className="text-sm md:text-base text-ink-muted">
            vLitePay is a non-custodial wallet for USDC, EURC, and cirBTC. Pay a username, trade local cash in escrow, and buy airtime and data from the same balance. Buy USDC with card. vLitePay does not hold your funds and is not a bank.
          </p>
        </section>

        {/* 6. FAQ */}
        <section aria-label="Questions" className="space-y-3">
          <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight">Questions</h2>
          <div className="space-y-2">
            {FAQ.map((item) => (
              <details key={item.q} className="glass-panel group p-4 open:shadow-card dark:open:shadow-card-dark transition-shadow">
                <summary className="cursor-pointer list-none min-h-[28px] text-sm md:text-base font-semibold flex items-center justify-between gap-3">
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

        <FinalCta appHref={APP_HREF} contactHref={SUPPORT_MAILTO} />

        {/* 7. Trust */}
        <section className="text-center max-w-lg mx-auto">
          <p className="text-sm text-ink-muted">
            vLitePay is a non-custodial wallet, not a bank. Your money moves on public stablecoin rails and you stay in
            control of your wallet.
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
          <p className="text-xs text-ink-muted">© 2026 vLitePay. All rights reserved.</p>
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
