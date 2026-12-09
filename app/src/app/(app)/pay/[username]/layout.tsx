import type { Metadata } from "next";
import type { ReactNode } from "react";

const USERNAME_RE = /^[a-z0-9_]{3,32}$/;

function cleanUsername(raw: string): string | null {
  const name = decodeURIComponent(raw).replace(/^@/, "").toLowerCase();
  return USERNAME_RE.test(name) ? name : null;
}

/** Link previews for pay links (vlitepay.com/@name): shows who is being paid, with a branded card made in opengraph-image.tsx. */
export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const name = cleanUsername(username);
  if (!name) return {};
  const title = `Pay @${name} on vLitePay`;
  const description = `Send USDC or EURC to @${name} in seconds. Open the link, review and confirm.`;
  const url = `/@${name}`;
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    openGraph: { type: "website", siteName: "vLitePay", title, description, url },
    twitter: { card: "summary_large_image", site: "@vlitepay", title, description },
  };
}

export default function PayLayout({ children }: { children: ReactNode }) {
  return children;
}
