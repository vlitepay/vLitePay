"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { ArrowDownUp, ArrowRightLeft, AtSign, Banknote, ChevronRight, Globe, Landmark, PiggyBank, QrCode, Send, HandCoins, type LucideIcon } from "lucide-react";
import { useP2PStore } from "@/store/useP2PStore";
import { TileArt } from "@/components/TileArt";
import { SectionHeader } from "@/components/SectionHeader";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";

interface Row {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  /** Artwork shown instead of the icon; the icon is the fallback if it can't load. */
  image?: string;
  tint?: string;
  gradient?: boolean;
  /** Opens a sheet. */
  kind?: TransferSheetKind;
  /** Runs instead of opening a sheet (e.g. Cash out goes to P2P). */
  onSelect?: () => void;
  /** Non-interactive, shown with a small badge (e.g. "Soon"). */
  badge?: string;
}

function Chip({ icon: Icon, image, tint, gradient }: Pick<Row, "icon" | "image" | "tint" | "gradient">) {
  return (
    <TileArt
      image={image}
      size={44}
      boxClassName="h-11 w-11"
      fallback={
        <div className={clsx("h-11 w-11 rounded-2xl flex items-center justify-center", gradient ? "bg-vlite-gradient text-white shadow-sm" : "glass-panel-flush")}>
          <Icon size={22} className={gradient ? undefined : tint} />
        </div>
      }
    />
  );
}

function Group({ title, rows, onOpen }: { title: string; rows: Row[]; onOpen: (r: Row) => void }) {
  return (
    <section className="space-y-2">
      <SectionHeader title={title} />
      <div className="glass-panel divide-y divide-black/[0.05] dark:divide-white/[0.06] overflow-hidden !p-0">
        {rows.map((r) => {
          const inner = (
            <>
              <Chip icon={r.icon} image={r.image} tint={r.tint} gradient={r.gradient} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold tracking-tight leading-tight">{r.label}</span>
                <span className="mt-0.5 block text-xs text-ink-muted leading-snug">{r.hint}</span>
              </span>
              {r.badge ? (
                <span className="shrink-0 rounded-full glass-panel-flush px-2.5 py-1 text-[11px] font-semibold text-ink-muted">{r.badge}</span>
              ) : (
                <ChevronRight size={18} className="shrink-0 text-ink-muted opacity-70" aria-hidden />
              )}
            </>
          );
          return r.badge ? (
            <div key={r.key} aria-disabled="true" className="flex items-center gap-3.5 px-4 py-3.5 opacity-65">
              {inner}
            </div>
          ) : (
            <button
              key={r.key}
              type="button"
              onClick={() => onOpen(r)}
              className="flex w-full min-h-[64px] items-center gap-3.5 px-4 py-3.5 text-left transition-all duration-150 active:bg-black/[0.04] dark:active:bg-white/[0.05] active:scale-[0.995]"
            >
              {inner}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function MoveHub() {
  const searchParams = useSearchParams();
  const router = useRouter();
  // Old links (?tab=send|swap|deposit|earn, and SearchOverlay's ?tab=send&to=…) open the matching sheet, same UI and no second entry point.
  const [sheet, setSheet] = useState<TransferSheetKind | null>(() => {
    const tab = searchParams.get("tab");
    return tab === "send" || tab === "deposit" || tab === "swap" || tab === "earn" ? tab : null;
  });

  // Cash out = sell to a local merchant on P2P, paid in local currency (same as Home's Cash out).
  function cashOut() {
    useP2PStore.getState().setTab("sell");
    router.push("/p2p");
  }

  const pay: Row[] = [
    { key: "send", label: "Send", hint: "To a @username or wallet address", icon: Send, image: "/icons/transfer/send.webp", gradient: true, kind: "send" },
    { key: "request", label: "Request", hint: "Share your pay link and QR code", icon: HandCoins, tint: "text-vlite-cyan", kind: "request" },
    { key: "username", label: "Username", hint: "Claim or change your @username", icon: AtSign, image: "/icons/transfer/username.webp", tint: "text-vlite-purple", kind: "username" },
  ];
  const fund: Row[] = [
    { key: "deposit", label: "Deposit", hint: "Receive USDC, EURC or cirBTC", icon: QrCode, image: "/icons/transfer/deposit.webp", tint: "text-violet-400", kind: "deposit" },
    { key: "cashout", label: "Cash out", hint: "Sell to a local merchant, paid in your currency", icon: Banknote, image: "/icons/transfer/cashout.webp", tint: "text-vlite-purple", onSelect: cashOut },
    { key: "bank", label: "Cash out to bank", hint: "Straight to your bank account", icon: Landmark, tint: "text-ink-muted", badge: "Soon" },
  ];
  const grow: Row[] = [
    { key: "swap", label: "Swap", hint: "Convert between USDC, EURC and cirBTC", icon: ArrowDownUp, image: "/icons/transfer/swap.webp", tint: "text-vlite-purple", kind: "swap" },
    { key: "earn", label: "Earn", hint: "Put idle USDC to work", icon: PiggyBank, image: "/icons/transfer/earn.webp", tint: "text-success", kind: "earn" },
    { key: "networks", label: "Move across networks", hint: "Between your own wallets on Arc, Base and more", icon: ArrowRightLeft, tint: "text-vlite-cyan", kind: "networks" },
    { key: "other", label: "Send to other chains", hint: "Pay someone on Base, Arbitrum and more", icon: Globe, image: "/icons/transfer/other-chains.webp", tint: "text-vlite-cyan", kind: "other" },
  ];

  function open(r: Row) {
    if (r.onSelect) r.onSelect();
    else if (r.kind) setSheet(r.kind);
  }

  return (
    <div className="space-y-5 animate-slide-up">
      <header className="px-1 pt-1">
        <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">Move money</h1>
        <p className="mt-1 text-sm text-ink-muted">Send, receive, convert and cash out from one place.</p>
      </header>

      <Group title="Pay people" rows={pay} onOpen={open} />
      <Group title="Add and cash out" rows={fund} onOpen={open} />
      <Group title="Grow and convert" rows={grow} onOpen={open} />

      <TransferSheet kind={sheet} onClose={() => setSheet(null)} />
    </div>
  );
}

export default function TransferPage() {
  return (
    <Suspense fallback={<div className="glass-panel h-64 animate-pulse bg-white/40 dark:bg-white/5 mt-4" />}>
      <MoveHub />
    </Suspense>
  );
}
