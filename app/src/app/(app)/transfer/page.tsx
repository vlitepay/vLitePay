"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { SendPanel } from "@/components/transfer/SendPanel";
import { SwapPanel } from "@/components/transfer/SwapPanel";
import { DepositPanel } from "@/components/transfer/DepositPanel";
import { EarnPanel } from "@/components/transfer/EarnPanel";
import { BankPanel } from "@/components/transfer/BankPanel";
import { Landmark } from "lucide-react";
import { UsernameCard } from "@/components/transfer/UsernameCard";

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
          : initialTabParam === "bank"
            ? "bank"
            : "send";
  const [tab, setTab] = useState<"send" | "swap" | "deposit" | "earn" | "bank">(initialTab);

  return (
    <div className="space-y-4 animate-slide-up pb-6">
<<<<<<< HEAD
      <h1 className="font-display text-xl font-semibold"> </h1>

=======
>>>>>>> 4578990 (Add bank cash-out placeholder and split Top Up cards)
      <button
        onClick={() => setTab("bank")}
        className={clsx(
          "inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-sm font-semibold transition-colors",
          tab === "bank" ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-muted"
        )}
      >
        <Landmark size={14} /> Bank
      </button>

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
        <>
          <SendPanel />
          <UsernameCard />
        </>
      ) : tab === "swap" ? (
        <SwapPanel />
      ) : tab === "deposit" ? (
        <DepositPanel />
      ) : tab === "earn" ? (
        <EarnPanel />
      ) : (
        <BankPanel />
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
