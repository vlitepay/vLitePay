import Link from "next/link";
import { BrandMark } from "./BrandMark";
import { ThemeToggle } from "./ThemeToggle";
import { SearchOverlay } from "./SearchOverlay";
import { WalletConnectButton } from "./WalletConnectButton";
import { NotificationBell } from "./NotificationBell";
import { NAV_ITEMS } from "@/lib/constants";

export function Header() {
  return (
    <header
      className="sticky top-0 z-40 pt-[env(safe-area-inset-top)] backdrop-blur-xl bg-surface-light/55 dark:bg-surface-dark/55 border-b border-black/[0.04] dark:border-white/[0.06] shadow-[0_1px_0_0_rgba(255,255,255,0.4)] dark:shadow-[0_1px_0_0_rgba(255,255,255,0.04)]"
    >
      <div className="mx-auto max-w-md md:max-w-4xl px-4 h-[52px] flex items-center justify-between">
        <Link href="/" className="flex items-center transition-opacity hover:opacity-90" aria-label="vLitePay home">
          <BrandMark size={34} />
        </Link>

        <nav className="hidden md:flex items-center gap-0.5">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className="px-3.5 py-2 rounded-xl text-sm font-medium text-ink-muted hover:text-ink-light dark:hover:text-ink-dark hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          <SearchOverlay />
          <NotificationBell />
          <WalletConnectButton />
        </div>
      </div>
    </header>
  );
}
