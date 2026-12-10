"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import { AtSign, Check, ChevronRight, Send, Wallet, X } from "lucide-react";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";
import { useMyUsername } from "@/hooks/useUsernameRegistry";
import { useVLiteStore } from "@/store/useVLiteStore";

const DISMISS_KEY = "vlitepay-get-started-dismissed";

/**
 * Three-step first run on Home: claim a username, add funds, make a first send. Each row opens the matching sheet. It hides itself once
 * all three are done (or when dismissed) and waits a moment before showing, so a returning user never sees it flash while balances and
 * the username are still loading.
 */
export function GetStartedCard({ hasFunds }: { hasFunds: boolean }) {
  const { isConnected } = useAccount();
  const { data: username, isFetched: usernameKnown } = useMyUsername();
  const firstSendDone = useVLiteStore((s) => s.hasCompletedFirstAction);
  const [sheet, setSheet] = useState<TransferSheetKind | null>(null);
  const [dismissed, setDismissed] = useState(true);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    try {
      setDismissed(window.localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }
    const t = window.setTimeout(() => setSettled(true), 1500);
    return () => window.clearTimeout(t);
  }, []);

  const hasUsername = typeof username === "string" && username.length > 0;
  const steps: { key: string; label: string; hint: string; done: boolean; kind: TransferSheetKind; Icon: typeof Send }[] = [
    { key: "username", label: "Claim your username", hint: "Get paid at @you", done: hasUsername, kind: "username", Icon: AtSign },
    { key: "fund", label: "Add funds", hint: "Deposit, card or P2P", done: hasFunds, kind: "deposit", Icon: Wallet },
    { key: "send", label: "Make your first send", hint: "Pay anyone in seconds", done: firstSendDone, kind: "send", Icon: Send },
  ];
  const doneCount = steps.filter((s) => s.done).length;

  const showCard = isConnected && settled && usernameKnown && !dismissed && doneCount < steps.length;

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // Storage unavailable: it is only hidden for this visit.
    }
  }

  const next = steps.find((s) => !s.done);

  // The sheet stays at the same spot in the tree whether or not the card is showing. Finishing the last step (a first send, say)
  // hides the card, and if the sheet lived in a different branch it would remount and wipe the receipt that is on screen.
  return (
    <>
      {showCard && (
      <div className="glass-panel p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Get started</p>
            <p className="text-xs text-ink-muted">
              {doneCount} of {steps.length} done
            </p>
          </div>
          <button type="button" onClick={dismiss} aria-label="Hide get started" className="h-10 w-10 -mr-2 flex items-center justify-center text-ink-muted">
            <X size={16} />
          </button>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
          <div className="h-full rounded-full bg-vlite-gradient transition-[width] duration-500" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>

        <ul className="mt-2 divide-y divide-black/[0.05] dark:divide-white/5">
          {steps.map((s) => {
            const isNext = next?.key === s.key;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  disabled={s.done}
                  onClick={() => setSheet(s.kind)}
                  className="flex w-full items-center gap-3 min-h-[56px] text-left disabled:cursor-default"
                >
                  <span
                    className={
                      s.done
                        ? "h-8 w-8 shrink-0 rounded-full bg-success/15 text-success flex items-center justify-center"
                        : isNext
                          ? "h-8 w-8 shrink-0 rounded-full bg-vlite-gradient text-white flex items-center justify-center"
                          : "h-8 w-8 shrink-0 rounded-full glass-panel-flush text-ink-muted flex items-center justify-center"
                    }
                  >
                    {s.done ? <Check size={16} aria-hidden /> : <s.Icon size={15} aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={"block text-sm font-semibold " + (s.done ? "text-ink-muted line-through" : "")}>{s.label}</span>
                    {!s.done && <span className="block text-xs text-ink-muted">{s.hint}</span>}
                  </span>
                  {!s.done && <ChevronRight size={16} className="shrink-0 text-ink-muted" aria-hidden />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      )}
      <TransferSheet kind={sheet} onClose={() => setSheet(null)} />
    </>
  );
}
