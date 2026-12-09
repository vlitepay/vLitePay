import { OG_SIZE, renderOgCard } from "@/lib/ogImage";

export const alt = "Pay on vLitePay";
export const size = OG_SIZE;
export const contentType = "image/png";

const USERNAME_RE = /^[a-z0-9_]{3,32}$/;

/** Share card for a pay link: names the person being paid. It never claims the username exists or shows any balance. */
export default async function Image({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const raw = decodeURIComponent(username).replace(/^@/, "").toLowerCase();
  const name = USERNAME_RE.test(raw) ? raw : null;
  return renderOgCard({
    eyebrow: "Pay link",
    title: name ? `Pay @${name}` : "Pay with vLitePay",
    subtitle: "Send USDC or EURC in seconds. Open the link, review and confirm.",
    footer: name ? `vlitepay.com/@${name}` : "vlitepay.com",
  });
}
