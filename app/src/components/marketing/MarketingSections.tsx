import { BadgeCheck, Link2, QrCode, Receipt, Send, UserRoundCheck, Wallet, type LucideIcon } from "lucide-react";

const STEPS: { title: string; body: string; Icon: LucideIcon }[] = [
  {
    title: "Sign in",
    body: "Use email, Google or your own wallet. Your wallet is created for you and stays in your control.",
    Icon: UserRoundCheck,
  },
  {
    title: "Add funds",
    body: "Deposit, buy with a card, or buy USDC from a local merchant while it sits safely in escrow.",
    Icon: Wallet,
  },
  {
    title: "Send, trade or top up",
    body: "Pay any @username, cash out to local currency, or buy airtime and data from the same balance.",
    Icon: Send,
  },
];

/** Three numbered steps. Cards are glass, numbers use the brand gradient. */
export function HowItWorks() {
  return (
    <section id="how" aria-label="How it works" className="scroll-mt-20 space-y-6">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-vlite-purple dark:text-vlite-cyan">How it works</p>
        <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-balance">Up and running in a minute</h2>
      </div>
      <ol className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {STEPS.map(({ title, body, Icon }, i) => (
          <li key={title} className="glass-panel relative p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-vlite-gradient text-white shadow-glow" aria-hidden>
                <Icon size={20} />
              </span>
              <span className="stat-mono text-3xl font-bold text-ink-muted/30" aria-hidden>
                {String(i + 1).padStart(2, "0")}
              </span>
            </div>
            <h3 className="font-semibold">{title}</h3>
            <p className="text-sm text-ink-muted text-pretty">{body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const EXTRAS: { title: string; body: string; Icon: LucideIcon; Extra?: LucideIcon }[] = [
  {
    title: "Pay links and QR",
    body: "Share vlitepay.com/@you with an amount and a note. Anyone can open it and pay.",
    Icon: Link2,
    Extra: QrCode,
  },
  {
    title: "Shareable receipts",
    body: "Turn any payment into a clean image card, in dark or light, ready to save or send.",
    Icon: Receipt,
  },
  {
    title: "Trusted merchants",
    body: "Ratings and badges show who has a track record before you open a trade.",
    Icon: BadgeCheck,
  },
];

/** "Built for everyday money": the newer features in one compact row. */
export function EverydayExtras() {
  return (
    <section aria-label="More from vLitePay" className="space-y-6">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.1em] text-vlite-purple dark:text-vlite-cyan">And more</p>
        <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-balance">Built for everyday money</h2>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {EXTRAS.map(({ title, body, Icon, Extra }) => (
          <div key={title} className="glass-panel p-5 space-y-3">
            <div className="flex items-center gap-2 text-vlite-purple dark:text-vlite-cyan" aria-hidden>
              <Icon size={22} />
              {Extra && <Extra size={22} />}
            </div>
            <h3 className="font-semibold">{title}</h3>
            <p className="text-sm text-ink-muted text-pretty">{body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Closing call to action on a brand-gradient card. */
export function FinalCta({ appHref, contactHref }: { appHref: string; contactHref: string }) {
  return (
    <section aria-label="Get started" className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-vlite-cyan via-vlite-indigo to-vlite-purple p-8 md:p-12 text-center text-white shadow-glow">
      <div aria-hidden className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-white/20 blur-3xl" />
      <div className="relative space-y-4">
        <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight text-balance">Ready to move money your way?</h2>
        <p className="mx-auto max-w-md text-sm md:text-base text-white/90 text-pretty">
          Create your wallet in under a minute. No bank account needed.
        </p>
        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href={appHref}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-white px-7 text-sm font-semibold text-[#0B1020] shadow-lg transition-opacity hover:opacity-90"
          >
            Launch app
          </a>
          <a
            href={contactHref}
            className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-white/40 px-7 text-sm font-semibold text-white transition-colors hover:bg-white/10"
          >
            Talk to us
          </a>
        </div>
      </div>
    </section>
  );
}
