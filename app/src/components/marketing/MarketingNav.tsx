import { BrandMark } from "@/components/BrandMark";
import { BrandWordmark } from "@/components/BrandWordmark";

/** Slim sticky bar for the public landing: brand on the left, a way into the app on the right. Pure server markup, no client JS. */
export function MarketingNav({ appHref, contactHref }: { appHref: string; contactHref: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-black/[0.06] dark:border-white/10 bg-surface-light/70 dark:bg-surface-dark/60 backdrop-blur-xl">
      <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-6">
        <a href="#top" className="flex items-center gap-2" aria-label="vLitePay home">
          <BrandMark size={30} />
          <BrandWordmark size="text-lg" />
        </a>
        <nav className="flex items-center gap-1 text-sm font-medium">
          <a href="#how" className="hidden sm:inline-flex min-h-[44px] items-center px-3 text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors">
            How it works
          </a>
          <a href={contactHref} className="hidden sm:inline-flex min-h-[44px] items-center px-3 text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors">
            Contact
          </a>
          <a href={appHref} className="btn-vlite-primary !rounded-full !px-4 !py-2 text-sm min-h-[40px]">
            Launch app
          </a>
        </nav>
      </div>
    </header>
  );
}
