import Image from "next/image";
import clsx from "clsx";
import { Send, Smartphone, ArrowLeftRight } from "lucide-react";
import { EscrowIcon, VaultIcon } from "./MarketingIcons";

/**
 * Five full-width, alternating photo/text rows for the marketing landing
 * — superseded the previous horizontally-scrolling "peeking" snap-card
 * carousel entirely (this file's name is kept since it's the file this
 * feature already lived in; it's no longer an autoplaying carousel, so
 * there's no client-side state/effects/matchMedia left at all — plain
 * server component now, smaller client bundle than before).
 *
 * Photos live at public/marketing/*.webp (uploaded as-is, no conversion,
 * no rename). Order/pairing given explicitly, not inferred from
 * filenames: send.webp->Send, p2p.webp->P2P, merchant.webp->Top Up,
 * bills.webp->Swap, move.webp->Earn.
 */
const ROWS = [
  {
    id: "send",
    src: "/marketing/send.webp",
    alt: "Sending stablecoins in the vLitePay app",
    title: "Send",
    blurb: "Pay an @name or a wallet. Same chain, or move USDC across chains with CCTP. If they have a username, it lands in the app, so you do not need the long address.",
    Icon: Send,
  },
  {
    id: "p2p",
    src: "/marketing/p2p.webp",
    alt: "P2P trading in the vLitePay app",
    title: "P2P",
    blurb: "Buy and sell local cash with merchants. Crypto sits in escrow until you release. Every trade has a ref, a timer, ratings, and a dispute path if something goes wrong.",
    Icon: EscrowIcon,
  },
  {
    id: "topup",
    src: "/marketing/merchant.webp",
    alt: "Topping up airtime and bills in the vLitePay app",
    title: "Top Up",
    blurb: "Airtime, data, TV, and electricity from your existing USDC or EURC balance. You pick the country and the biller; the bill is paid in local currency.",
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
    src: "/marketing/move.webp",
    alt: "Earning yield with vLitePay",
    title: "Earn",
    blurb: "Optional USDC vaults. Withdraw back to the same wallet whenever you want. The yield can move, and it is not guaranteed.",
    Icon: VaultIcon,
  },
] as const;

export function MarketingPhotoCarousel() {
  return (
    <div className="space-y-10">
      {ROWS.map((row, i) => {
        const imageFirst = i % 2 === 0;
        return (
          <div key={row.id} className={clsx("flex flex-col md:flex-row items-center gap-6", !imageFirst && "md:flex-row-reverse")}>
            <div className="glass-panel relative overflow-hidden rounded-2xl w-full md:w-1/2 aspect-[4/3]">
              <Image
                src={row.src}
                alt={row.alt}
                fill
                sizes="(min-width: 768px) 384px, 100vw"
                className="rounded-2xl object-cover"
              />
            </div>
            <div className="w-full md:w-1/2 space-y-2">
              <row.Icon size={24} className="text-vlite-cyan" />
              <h3 className="font-display text-xl font-semibold">{row.title}</h3>
              <p className="text-sm text-ink-muted">{row.blurb}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
