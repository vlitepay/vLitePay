"use client";

import { useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { useAccount } from "wagmi";
import { SendPanel } from "@/components/transfer/SendPanel";
import { UsernameCard } from "@/components/transfer/UsernameCard";
import { OtherChainsPanel } from "@/components/transfer/OtherChainsPanel";

/**
 * The Send tab's content: an [ Arc ] [ Other chains ] toggle (Circle wallets only — they're the ones with per-chain
 * wallets) over either the existing Send form (default, untouched) or the per-chain balances. The Send form stays
 * mounted while "Other chains" is showing, so switching back keeps what was typed.
 */
export function SendTabBody() {
  const { connector } = useAccount();
  const isCircle = connector?.id === "circle-email";
  const [view, setView] = useState<"arc" | "chains">("arc");
  const activeView = isCircle ? view : "arc";

  return (
    <>
      {isCircle && (
        <div className="flex justify-end">
          <div className="glass-panel-flush rounded-full p-1 flex" role="tablist" aria-label="Send from">
            {(
              [
                ["arc", "Arc"],
                ["chains", "Other chains"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeView === key}
                onClick={() => setView(key)}
                className={clsx(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors flex items-center gap-1.5",
                  activeView === key ? "bg-vlite-navy-light text-white" : "text-ink-muted"
                )}
              >
                {key === "arc" && <Image src="/chains/arc.svg" alt="" width={14} height={14} className="object-contain" />}
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={clsx("space-y-4", activeView !== "arc" && "hidden")}>
        <SendPanel />
        <UsernameCard />
      </div>

      {activeView === "chains" && <OtherChainsPanel />}
    </>
  );
}
