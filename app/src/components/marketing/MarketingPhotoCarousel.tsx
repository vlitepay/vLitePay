import Image from "next/image";
import clsx from "clsx";
import { Send, ArrowLeftRight } from "lucide-react";
import { EscrowIcon, VaultIcon } from "./MarketingIcons";
import { RevealGroup } from "./RevealGroup";
import { TileArt } from "@/components/TileArt";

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
    blurb: "Pay @name or a wallet. Same chain, or move USDC across chains with CCTP. If they have a username, they get it in the app — no long address.",
    Icon: Send,
    icon: "/icons/transfer/send.webp",
  },
  {
    id: "p2p",
    src: "/marketing/p2p.webp",
    alt: "P2P trading in the vLitePay app",
    title: "P2P",
    blurb: "Buy and sell local cash with merchants. Crypto sits in escrow until you release. Every trade has a ref, a timer, ratings, and a dispute path if something goes wrong.",
    Icon: EscrowIcon,
    icon: "/icons/transfer/p2p.webp",
  },
  {
    id: "topup",
    src: "/marketing/merchant.webp",
    alt: "Topping up airtime and data in the vLitePay app",
    title: "Top Up",
    blurb: "Airtime and data from your existing USDC or EURC balance. You pick the country and the biller; the bill is paid in local currency.",
    icon: "/icons/transfer/topup.webp",
  },
  {
    id: "swap",
    src: "/marketing/bills.webp",
    alt: "Swapping stablecoins in the vLitePay app",
    title: "Swap",
    blurb: "Trade USDC, EURC, and cirBTC in one place. See the quote, check what you pay and receive, then confirm.",
    Icon: ArrowLeftRight,
    icon: "/icons/transfer/swap.webp",
  },
  {
    id: "earn",
    title: "Earn",
    blurb: "Optional USDC vaults. Withdraw to the same wallet when you want. Yield can move — it is not guaranteed.",
    Icon: VaultIcon,
    icon: "/icons/transfer/earn.webp",
  },
] as const;

// Product icon sizes (were 24px). Art = the app's own Transfer-tile artwork (all five rows); glyph = the line-icon fallback if an image fails to load.
const ICON_ART_SIZE = 64;
const ICON_GLYPH_SIZE = 48;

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
              <TileArt
                image={"icon" in row ? row.icon : undefined}
                size={ICON_ART_SIZE}
                fallback={"Icon" in row ? <row.Icon size={ICON_GLYPH_SIZE} className="text-vlite-cyan" /> : null}
              />
              <h3 className="font-display text-xl font-semibold">{row.title}</h3>
              <p className="text-sm text-ink-muted">{row.blurb}</p>
            </div>
          </div>
        );
      })}
    </RevealGroup>
  );
}
