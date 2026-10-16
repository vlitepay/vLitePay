"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { SendTabBody } from "@/components/transfer/SendTabBody";
import { SwapPanel } from "@/components/transfer/SwapPanel";
import { DepositPanel } from "@/components/transfer/DepositPanel";
import { EarnPanel } from "@/components/transfer/EarnPanel";

function TransferTabs() {
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get("tab");
  const initialTab =
    initialTabParam === "deposit"
      ? "deposit"
      : initialTabParam === "swap"
        ? "swap"
        : initialTabParam === "earn"
          ? "earn"
          : "send";
  const [tab, setTab] = useState<"send" | "swap" | "deposit" | "earn">(initialTab);

  return (
    <div className="space-y-4 animate-slide-up pb-6">
      <div className="glass-panel-flush rounded-2xl p-1 flex">
        {(["send", "swap", "deposit", "earn"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={clsx(
              "flex-1 rounded-xl py-2.5 text-sm font-semibold capitalize transition-colors",
              tab === t ? "bg-vlite-navy-light text-white" : "text-ink-muted"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "send" ? (
        <SendTabBody />
      ) : tab === "swap" ? (
        <SwapPanel />
      ) : tab === "deposit" ? (
        <DepositPanel />
      ) : (
        <EarnPanel />
      )}
    </div>
  );
}

export default function TransferPage() {
  return (
    <Suspense fallback={<div className="glass-panel h-64 animate-pulse bg-white/40 dark:bg-white/5 mt-4" />}>
      <TransferTabs />
    </Suspense>
  );
}
