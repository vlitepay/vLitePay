"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  ArrowDownUp,
  ArrowRightLeft,
  AtSign,
  Banknote,
  ChevronRight,
  Globe,
  Landmark,
  PiggyBank,
  QrCode,
  Send,
  HandCoins,
  type LucideIcon,
} from "lucide-react";
import { useP2PStore } from "@/store/useP2PStore";
import { TileArt } from "@/components/TileArt";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";

interface Row {
  key: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  image?: string;
  tint?: string;
  gradient?: boolean;
  kind?: TransferSheetKind;
  onSelect?: () => void;
  badge?: string;
}

function Chip({
  icon: Icon,
  image,
  tint,
  gradient,
  size = 40,
}: Pick<Row, "icon" | "image" | "tint" | "gradient"> & { size?: number }) {
  const box = size >= 44 ? "h-11 w-11" : "h-10 w-10";
  return (
    <TileArt
      image={image}
      size={size}
      boxClassName={box}
      fallback={
        <div
          className={clsx(
            box,
            "rounded-2xl flex items-center justify-center",
            gradient ? "bg-vlite-gradient text-white shadow-sm" : "glass-panel-flush"
          )}
        >
          <Icon size={Math.round(size * 0.5)} className={gradient ? undefined : tint} />
        </div>
      }
    />
  );
}

function SoftLabel({ children }: { children: string }) {
  return (
    <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{children}</p>
  );
}

function CompactGroup({ title, rows, onOpen }: { title: string; rows: Row[]; onOpen: (r: Row) => void }) {
  return (
    <section className="space-y-2">
      <SoftLabel>{title}</SoftLabel>
      <div className="glass-panel divide-y divide-black/[0.05] dark:divide-white/[0.06] overflow-hidden !p-0">
        {rows.map((r) => {
          const inner = (
            <>
              <Chip icon={r.icon} image={r.image} tint={r.tint} gradient={r.gradient} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold tracking-tight leading-tight">{r.label}</span>
                <span className="mt-0.5 block text-[11px] text-ink-muted leading-snug">{r.hint}</span>
              </span>
              {r.badge ? (
                <span className="shrink-0 rounded-full glass-panel-flush px-2.5 py-1 text-[10px] font-semibold text-ink-muted">
                  {r.badge}
                </span>
              ) : (
                <ChevronRight size={16} className="shrink-0 text-ink-muted opacity-60" aria-hidden />
              )}
            </>
          );
          return r.badge ? (
            <div key={r.key} aria-disabled="true" className="flex items-center gap-3 px-3.5 py-3 opacity-60">
              {inner}
            </div>
          ) : (
            <button
              key={r.key}
              type="button"
              onClick={() => onOpen(r)}
              className="flex w-full min-h-[56px] items-center gap-3 px-3.5 py-3 text-left transition-all duration-150 active:bg-black/[0.04] dark:active:bg-white/[0.05] active:scale-[0.995]"
            >
              {inner}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function FeaturedCard({
  label,
  hint,
  icon: Icon,
  image,
  gradient,
  tint,
  onClick,
}: {
  label: string;
  hint: string;
  icon: LucideIcon;
  image?: string;
  gradient?: boolean;
  tint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass-panel relative flex flex-1 flex-col items-start gap-3 p-4 text-left transition-all duration-150 hover:bg-white/50 dark:hover:bg-white/[0.07] active:scale-[0.98] min-h-[120px]"
    >
      <Chip icon={Icon} image={image} tint={tint} gradient={gradient} size={48} />
      <span className="mt-auto">
        <span className="block text-[15px] font-semibold tracking-tight">{label}</span>
        <span className="mt-0.5 block text-[11px] text-ink-muted">{hint}</span>
      </span>
    </button>
  );
}

function MoveHub() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [sheet, setSheet] = useState<TransferSheetKind | null>(() => {
    const tab = searchParams.get("tab");
    return tab === "send" || tab === "deposit" || tab === "swap" || tab === "earn" ? tab : null;
  });

  function cashOut() {
    useP2PStore.getState().setTab("sell");
    router.push("/p2p");
  }

  function openKind(kind: TransferSheetKind) {
    setSheet(kind);
  }

  function open(r: Row) {
    if (r.onSelect) r.onSelect();
    else if (r.kind) setSheet(r.kind);
  }

  const people: Row[] = [
    { key: "request", label: "Request", hint: "Pay link and QR", icon: HandCoins, tint: "text-vlite-cyan", kind: "request" },
    {
      key: "username",
      label: "Username",
      hint: "Claim or change @username",
      icon: AtSign,
      image: "/icons/transfer/username.webp",
      tint: "text-vlite-purple",
      kind: "username",
    },
  ];

  const cash: Row[] = [
    {
      key: "cashout",
      label: "Cash out",
      hint: "Sell to a local merchant",
      icon: Banknote,
      image: "/icons/transfer/cashout.webp",
      tint: "text-vlite-purple",
      onSelect: cashOut,
    },
    {
      key: "bank",
      label: "Cash out to bank",
      hint: "Straight to your account",
      icon: Landmark,
      tint: "text-ink-muted",
      badge: "Soon",
    },
  ];

  const convert: Row[] = [
    {
      key: "swap",
      label: "Swap",
      hint: "USDC, EURC, cirBTC",
      icon: ArrowDownUp,
      image: "/icons/transfer/swap.webp",
      tint: "text-vlite-purple",
      kind: "swap",
    },
    {
      key: "earn",
      label: "Earn",
      hint: "Put idle USDC to work",
      icon: PiggyBank,
      image: "/icons/transfer/earn.webp",
      tint: "text-success",
      kind: "earn",
    },
    {
      key: "networks",
      label: "Move across networks",
      hint: "Your wallets on Arc, Base…",
      icon: ArrowRightLeft,
      image: "/icons/transfer/other-chains.webp",
      tint: "text-vlite-cyan",
      kind: "networks",
    },
    {
      key: "other",
      label: "Send to other chains",
      hint: "From balances on Base, Arb…",
      icon: Globe,
      image: "/icons/transfer/other-chains.webp",
      tint: "text-vlite-cyan",
      kind: "other",
    },
  ];

  return (
    <div className="space-y-5 animate-slide-up pb-2">
      <header className="px-0.5 pt-0.5">
        <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">Move money</h1>
      </header>

      {/* Primary intents — one tap into existing sheets */}
      <div className="flex gap-3">
        <FeaturedCard
          label="Send"
          hint="Pay anyone"
          icon={Send}
          image="/icons/transfer/send.webp"
          gradient
          onClick={() => openKind("send")}
        />
        <FeaturedCard
          label="Deposit"
          hint="Add funds"
          icon={QrCode}
          image="/icons/transfer/deposit.webp"
          tint="text-violet-400"
          onClick={() => openKind("deposit")}
        />
      </div>

      <CompactGroup title="People" rows={people} onOpen={open} />
      <CompactGroup title="Cash" rows={cash} onOpen={open} />
      <CompactGroup title="Convert & networks" rows={convert} onOpen={open} />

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
