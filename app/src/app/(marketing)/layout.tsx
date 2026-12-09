import type { Metadata } from "next";

/**
 * The public marketing route group's own layout — deliberately bare.
 * No <Providers> (so no WagmiProvider, no wallet reconnect attempt, no
 * CircleSessionGuard — nothing Circle-related loads on this page at all),
 * no AuthGate, no Header, no BottomNav, no ActiveTradeBanner. Sits
 * directly under the root layout's <body>, which already carries the same
 * font-sans/vlite-mesh background every other page uses — nothing extra
 * to add for that. See (marketing)/marketing/page.tsx for the page itself
 * and src/middleware.ts for how a request ever reaches this route.
 */
// The public site lives on its own domain, so link previews and canonical URLs resolve against it, not the app subdomain.
export const metadata: Metadata = {
  metadataBase: new URL((process.env.NEXT_PUBLIC_SITE_URL || "https://vlitepay.com").replace(/\/+$/, "")),
};

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh flex flex-col">{children}</div>;
}
