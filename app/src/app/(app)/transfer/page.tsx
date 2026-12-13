"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import clsx from "clsx";
import {
  ArrowDownUp,
  ArrowRightLeft,
  AtSign,
  Banknote,
  Globe,
  Landmark,
  Link2,
  PiggyBank,
  QrCode,
  Send,
  HandCoins,
  type LucideIcon,
} from "lucide-react";
import { useP2PStore } from "@/store/useP2PStore";
import { TileArt } from "@/components/TileArt";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";
import { PayLinkSheet } from "@/components/transfer/PayLinkSheet";

interface Action {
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

function ActionIcon({
  icon: Icon,
  image,
  tint,
  gradient,
  size,
}: {
  icon: LucideIcon;
  image?: string;
  tint?: string;
  gradient?: boolean;
  size: number;
}) {
  const box = size >= 48 ? "h-12 w-12" : size >= 40 ? "h-10 w-10" : "h-9 w-9";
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
          <Icon size={Math.round(size * 0.48)} className={gradient ? undefined : tint} />
        </div>
      }
    />
  );
}

function FeaturedCard({
  label,
  hint,
  icon,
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
      className="relative flex flex-1 flex-col items-start gap-3 overflow-hidden rounded-[1.5rem] glass-panel p-4 text-left min-h-[132px] transition-all duration-150 active:scale-[0.98]"
    >
      <div className="portfolio-wash absolute inset-0" aria-hidden />
      <span className="relative">
        <ActionIcon icon={icon} image={image} gradient={gradient} tint={tint} size={48} />
      </span>
      <span className="relative mt-auto">
        <span className="block text-[15px] font-semibold tracking-tight">{label}</span>
        <span className="mt-0.5 block text-[11px] text-ink-muted">{hint}</span>
      </span>
    </button>
  );
}

function GalleryCard({ action, onOpen }: { action: Action; onOpen: (a: Action) => void }) {
  const disabled = !!action.badge;
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2 w-full">
        <ActionIcon
          icon={action.icon}
          image={action.image}
          tint={action.tint}
          gradient={action.gradient}
          size={36}
        />
        {action.badge && (
          <span className="rounded-full glass-panel-flush px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
            {action.badge}
          </span>
        )}
      </div>
      <span className="mt-auto pt-2">
        <span className="block text-[13px] font-semibold tracking-tight leading-tight">{action.label}</span>
        <span className="mt-0.5 block text-[10px] text-ink-muted leading-snug line-clamp-2">{action.hint}</span>
      </span>
    </>
  );

  if (disabled) {
    return (
      <div className="glass-panel-flush flex flex-col items-start rounded-2xl p-3.5 min-h-[108px] opacity-60">
        {inner}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(action)}
      className="glass-panel-flush flex flex-col items-start rounded-2xl p-3.5 min-h-[108px] text-left transition-all duration-150 active:scale-[0.98] active:bg-black/[0.04] dark:active:bg-white/[0.05]"
    >
      {inner}
    </button>
  );
}

function SoftLabel({ children }: { children: string }) {
  return (
    <p className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-muted">{children}</p>
  );
}

function Gallery({ title, actions, onOpen }: { title: string; actions: Action[]; onOpen: (a: Action) => void }) {
  return (
    <section className="space-y-2">
      <SoftLabel>{title}</SoftLabel>
      <div className="grid grid-cols-2 gap-2.5">
        {actions.map((a) => (
          <GalleryCard key={a.key} action={a} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}

function MoveHub() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [sheet, setSheet] = useState<TransferSheetKind | null>(() => {
    const tab = searchParams.get("tab");
    return tab === "send" || tab === "deposit" || tab === "swap" || tab === "earn" ? tab : null;
  });
  const [payOpen, setPayOpen] = useState(false);

  function cashOut() {
    useP2PStore.getState().setTab("sell");
    router.push("/p2p");
  }

  function openKind(kind: TransferSheetKind) {
    setSheet(kind);
  }

  function open(a: Action) {
    if (a.onSelect) a.onSelect();
    else if (a.kind) setSheet(a.kind);
  }

  const people: Action[] = [
    { key: "request", label: "Request", hint: "Pay link and QR", icon: HandCoins, tint: "text-vlite-cyan", kind: "request" },
    {
      key: "pay",
      label: "Pay link",
      hint: "Paste a request link",
      icon: Link2,
      tint: "text-vlite-purple",
      onSelect: () => setPayOpen(true),
    },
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

  const cash: Action[] = [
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
      label: "To bank",
      hint: "Straight to your account",
      icon: Landmark,
      tint: "text-ink-muted",
      badge: "Soon",
    },
  ];

  const convert: Action[] = [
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
      hint: "Idle USDC to work",
      icon: PiggyBank,
      image: "/icons/transfer/earn.webp",
      tint: "text-success",
      kind: "earn",
    },
    {
      key: "networks",
      label: "Move networks",
      hint: "Your wallets on Arc, Base…",
      icon: ArrowRightLeft,
      tint: "text-vlite-cyan",
      kind: "networks",
    },
    {
      key: "other",
      label: "Other chains",
      hint: "Pay from Base, Arb balances",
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

      <Gallery title="People" actions={people} onOpen={open} />
      <Gallery title="Cash" actions={cash} onOpen={open} />
      <Gallery title="Convert & networks" actions={convert} onOpen={open} />

      <TransferSheet kind={sheet} onClose={() => setSheet(null)} />
      <PayLinkSheet open={payOpen} onClose={() => setPayOpen(false)} />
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
