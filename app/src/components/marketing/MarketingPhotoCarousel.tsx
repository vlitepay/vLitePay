import Image from "next/image";
import clsx from "clsx";
import { Send, Smartphone, ArrowLeftRight } from "lucide-react";
import { EscrowIcon, VaultIcon } from "./MarketingIcons";
import { RevealGroup } from "./RevealGroup";

/**
 * Five full-width, alternating photo/text rows for the marketing landing
 * — superseded the previous horizontally-scrolling "peeking" snap-card
 * carousel entirely (this file's name is kept since it's the file this
 * feature already lived in; it's no longer an autoplaying carousel, so
 * there's no client-side state/effects/matchMedia left at all — plain
 * server component now, smaller client bundle than before).
 *
 * Photos live at public/marketing/*.webp (uploaded as-is, no conversion,
 * no rename). Send, P2P, Top Up and Swap carry a photo (one crop each):
 * send.webp->Send, p2p.webp->P2P, merchant.webp->Top Up, bills.webp->Swap.
 * Earn is a text-only row. (move.webp is the hero photo on the page itself.)
 * Each row fades in and rises once as it enters the viewport (RevealGroup).
 */
const ROWS = [
  {
    id: "send",
    src: "/marketing/send.webp",
    alt: "Sending stablecoins in the vLitePay app",
    title: "Send",
    blurb: "Pay anyone with just an @username or a wallet address: same chain, or send USDC across chains. Usernames resolve instantly inside the app, so you never have to copy and paste long addresses.",
    Icon: Send,
  },
  {
    id: "p2p",
    src: "/marketing/p2p.webp",
    alt: "P2P trading in the vLitePay app",
    title: "P2P",
    blurb: "Buy and sell local cash with merchants. Crypto stays locked until you release. Each trade has a ref, a timer, and ratings. Open a dispute if it goes wrong.",
    Icon: EscrowIcon,
  },
  {
    id: "topup",
    src: "/marketing/merchant.webp",
    alt: "Topping up airtime and data in the vLitePay app",
    title: "Top Up",
    blurb: "Airtime and data from the USDC or EURC you already hold. Pick the country and the network.",
    Icon: Smartphone,
  },
  {
    id: "swap",
    src: "/marketing/bills.webp",
    alt: "Swapping stablecoins in the vLitePay app",
    title: "Swap",
    blurb: "Trade USDC, EURC, and cirBTC in one place. See the quote, check what you pay and receive, then confirm.",
    Icon: ArrowLeftRight,
  },
  {
    id: "earn",
    title: "Earn",
    blurb: "Optional USDC vaults. Withdraw back to the same wallet. The rate can change. It is not guaranteed.",
    Icon: VaultIcon,
  },
] as const;

export function MarketingPhotoCarousel() {
  return (
    <RevealGroup className="space-y-10">
      {ROWS.map((row, i) => {
        const imageFirst = i % 2 === 0;
        return (
          <div
            key={row.id}
            data-reveal
            className={clsx("marketing-reveal flex flex-col md:flex-row items-center gap-6", !imageFirst && "md:flex-row-reverse")}
          >
            {"src" in row && (
              <div className="glass-panel relative overflow-hidden rounded-2xl w-full md:w-1/2 aspect-[4/3]">
                <Image
                  src={row.src}
                  alt={row.alt}
                  fill
                  sizes="(min-width: 768px) 384px, 100vw"
                  className="rounded-2xl object-cover"
                />
              </div>
            )}
            <div className={clsx("w-full space-y-2", "src" in row && "md:w-1/2")}>
              <row.Icon size={24} className="text-vlite-cyan" />
              <h3 className="font-display text-xl font-semibold">{row.title}</h3>
              <p className="text-sm text-ink-muted">{row.blurb}</p>
            </div>
          </div>
        );
      })}
    </RevealGroup>
  );
}
