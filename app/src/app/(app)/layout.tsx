import { Providers } from "@/components/Providers";
import { AuthSync } from "@/components/auth/AuthSync";
import { Header } from "@/components/Header";
import { BottomNav } from "@/components/BottomNav";
import { ActiveTradeBanner } from "@/components/p2p/ActiveTradeBanner";
import { AuthGate } from "@/components/auth/AuthGate";
import { PublicIconPreload } from "@/components/PublicIconPreload";

/**
 * The logged-in app shell — Providers (WagmiProvider, QueryClientProvider,
 * ThemeSync, CircleSessionGuard), AuthSync, AuthGate, Header, the main
 * content wrapper, ActiveTradeBanner, and BottomNav — all extracted
 * verbatim from the old root layout.tsx (see that file's own comment) so
 * every existing route (Home, Transfer, P2P, Top Up, Profile, Support,
 * Admin) renders byte-for-byte the same as before. This route group adds
 * no URL segment, so none of those routes' paths change either. The new
 * (marketing) group sits alongside this one and deliberately does NOT use
 * this layout — no wallet provider, no Circle session code, no Header, no
 * BottomNav — per that page's own "no Connect, no wallet" requirement.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <PublicIconPreload />
      <AuthSync />
      <AuthGate>
        <Header />
        <main className="mx-auto max-w-md md:max-w-4xl px-4 pb-28 md:pb-12 pt-4">{children}</main>
        <ActiveTradeBanner />
        <BottomNav />
      </AuthGate>
    </Providers>
  );
}
