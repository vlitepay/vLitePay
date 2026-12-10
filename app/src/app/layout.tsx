import type { Metadata, Viewport } from "next";
// Fonts are bundled locally via @fontsource (same Inter / IBM Plex Mono
// families, same weights) instead of next/font/google, so the dev server
// never depends on reaching fonts.googleapis.com at startup. Static,
// discrete weight files are used (rather than a variable font) to match
// the exact optical sizing the app previously rendered with. The
// --font-inter / --font-mono CSS variables these previously exposed are now
// declared directly in globals.css, so Tailwind config and every component
// that reference them are unaffected.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://app.vlitepay.com").replace(/\/+$/, "");
const TITLE = "vLitePay: Your money. Local rails. One wallet.";
const DESCRIPTION = "Pay a username. Trade USDC for local cash in escrow. Top up airtime and data from the same balance.";

// Open Graph and Twitter cards for every page. The preview image comes from opengraph-image.tsx / twitter-image.tsx in this folder.
export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: { default: TITLE, template: "%s | vLitePay" },
  description: DESCRIPTION,
  applicationName: "vLitePay",
  keywords: ["vLitePay", "USDC wallet", "stablecoin", "P2P escrow", "airtime top up", "send money by username"],
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/pwa/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icons/pwa/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/icons/pwa/apple-touch-icon.png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    siteName: "vLitePay",
    title: TITLE,
    description: DESCRIPTION,
    url: "/",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    site: "@vlitepay",
    creator: "@vlitepay",
    title: TITLE,
    description: DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "vLitePay",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B0E1A",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark min-h-dvh" suppressHydrationWarning>
      <body className="font-sans min-h-dvh">{children}</body>
    </html>
  );
}
