"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useP2PStore } from "@/store/useP2PStore";
import clsx from "clsx";
import { ArrowDownUp, AtSign, Banknote, ChevronRight, Globe, PiggyBank, QrCode, Send, type LucideIcon } from "lucide-react";
import { TileArt } from "@/components/TileArt";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";

interface GalleryCard {
  kind: TransferSheetKind;
  label: string;
  icon: LucideIcon;
  /** Artwork shown instead of the icon (same 48px box for every card); the icon is the fallback if it can't load. */
  image?: string;
  tint?: string;
  gradient?: boolean;
}

// Row 1 — Move money
const MOVE_MONEY: GalleryCard[] = [
  { kind: "send", label: "Send", icon: Send, image: "/icons/transfer/send.webp", gradient: true },
  { kind: "other", label: "Other chains", icon: Globe, image: "/icons/transfer/other-chains.webp", tint: "text-vlite-cyan" },
  { kind: "deposit", label: "Deposit", icon: QrCode, image: "/icons/transfer/deposit.webp", tint: "text-violet-400" },
];

// Row 2 — Grow / convert
const GROW: GalleryCard[] = [
  { kind: "swap", label: "Swap", icon: ArrowDownUp, image: "/icons/transfer/swap.webp", tint: "text-vlite-purple" },
  { kind: "earn", label: "Earn", icon: PiggyBank, image: "/icons/transfer/earn.webp", tint: "text-success" },
];

const cardClass = "glass-panel flex flex-col items-center gap-2.5 px-2 py-5 text-center transition-transform duration-150";

function Chip({ icon: Icon, image, tint, gradient }: { icon: LucideIcon; image?: string; tint?: string; gradient?: boolean }) {
  return (
    <TileArt
      image={image}
      size={48}
      fallback={
        <div className={clsx("h-12 w-12 rounded-2xl flex items-center justify-center", gradient ? "bg-vlite-gradient text-white" : "glass-panel-flush")}>
          <Icon size={24} className={gradient ? undefined : tint} />
        </div>
      }
    />
  );
}

function TransferGallery() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // Old links (?tab=send|swap|deposit|earn, and SearchOverlay's ?tab=send&to=…) open the matching sheet — same UI, no second entry point.
  const [sheet, setSheet] = useState<TransferSheetKind | null>(() => {
    const tab = searchParams.get("tab");
    return tab === "send" || tab === "deposit" || tab === "swap" || tab === "earn" ? tab : null;
  });

  function renderCard(c: GalleryCard) {
    return (
      <button key={c.kind} type="button" onClick={() => setSheet(c.kind)} className={clsx(cardClass, "active:scale-95")}>
        <Chip icon={c.icon} image={c.image} tint={c.tint} gradient={c.gradient} />
        <span className="text-sm font-semibold leading-tight">{c.label}</span>
      </button>
    );
  }

  return (
    <div className="space-y-5 animate-slide-up">
      <section className="space-y-3">
        <p className="px-1 text-sm font-medium text-ink-muted">Move money</p>
        <div className="grid grid-cols-3 gap-3">{MOVE_MONEY.map(renderCard)}</div>
      </section>

      <section className="space-y-3">
        <p className="px-1 text-sm font-medium text-ink-muted">Grow &amp; convert</p>
        <div className="grid grid-cols-3 gap-3">
          {GROW.map(renderCard)}
          {/* Cash out = sell crypto for local currency on P2P (same as Home's Cash out). */}
          <button
            type="button"
            onClick={() => {
              useP2PStore.getState().setTab("sell");
              router.push("/p2p");
            }}
            className={clsx(cardClass, "active:scale-95")}
          >
            <Chip icon={Banknote} image="/icons/transfer/cashout.webp" tint="text-vlite-purple" />
            <span className="text-sm font-semibold leading-tight">Cash out</span>
          </button>
        </div>
      </section>

      {/* Username keeps its own entry (not folded into Send). */}
      <button type="button" onClick={() => setSheet("username")} className="glass-panel w-full flex items-center gap-3 px-4 py-4 text-left active:scale-[0.99] transition-transform">
        <Chip icon={AtSign} image="/icons/transfer/username.webp" tint="text-vlite-purple" />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold">Username</span>
          <span className="block text-[11px] text-ink-muted">Claim or change your @username</span>
        </span>
        <ChevronRight size={18} className="text-ink-muted shrink-0" />
      </button>

      <TransferSheet kind={sheet} onClose={() => setSheet(null)} />
    </div>
  );
}

export default function TransferPage() {
  return (
    <Suspense fallback={<div className="glass-panel h-64 animate-pulse bg-white/40 dark:bg-white/5 mt-4" />}>
      <TransferGallery />
    </Suspense>
  );
}
