"use client";

import { Suspense, useEffect, useState, type FocusEvent } from "react";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { SendPanel } from "@/components/transfer/SendPanel";
import { OtherChainsPanel } from "@/components/transfer/OtherChainsPanel";
import { DepositPanel } from "@/components/transfer/DepositPanel";
import { SwapPanel } from "@/components/transfer/SwapPanel";
import { EarnPanel } from "@/components/transfer/EarnPanel";
import { UsernameCard } from "@/components/transfer/UsernameCard";
import { RequestPanel } from "@/components/transfer/RequestPanel";
import { MoveNetworksPanel } from "@/components/transfer/MoveNetworksPanel";

export type TransferSheetKind = "send" | "other" | "deposit" | "swap" | "earn" | "username" | "request" | "networks";

/** Title + sheet height per kind. "tall" = a fixed ~62% of the viewport; the others are only as tall as their content (capped at 62%). */
const SHEETS: Record<TransferSheetKind, { title: string; tall: boolean }> = {
  send: { title: "Send", tall: true },
  other: { title: "Other chains", tall: true },
  deposit: { title: "Deposit", tall: true },
  swap: { title: "Swap", tall: true },
  earn: { title: "Earn", tall: false },
  username: { title: "Username", tall: false },
  request: { title: "Request money", tall: true },
  networks: { title: "Move across networks", tall: true },
};

function Panel({ kind }: { kind: TransferSheetKind }) {
  switch (kind) {
    case "send":
      return <SendPanel />; // the Arc Send panel: recipient, token, destination, fees, submit
    case "other":
      return <OtherChainsPanel />; // incl. its Send | Send to Arc toggle, both flows unchanged
    case "deposit":
      return <DepositPanel />;
    case "swap":
      return <SwapPanel />;
    case "earn":
      return <EarnPanel />;
    case "username":
      return <UsernameCard />;
    case "networks":
      return <MoveNetworksPanel />; // move USDC between your own wallets on Arc and the other networks
    case "request":
      return <RequestPanel />; // your @username pay link as a QR code, with optional amount and note
  }
}

/** Keep a focused amount/text field in view (above the on-screen keyboard) once the keyboard has had time to open. */
function keepFocusedFieldVisible(e: FocusEvent<HTMLDivElement>) {
  const el = e.target as HTMLElement;
  if (!el.matches("input, textarea")) return;
  window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
}

/**
 * ONE bottom sheet for every Transfer action, used by the Transfer page's card gallery and by Home's Add funds / Transfer funds tiles.
 * Same family as the Buy-with-card sheet (HomeActionSheet: handle, radius, dim backdrop, safe-area padding). It only MOUNTS the
 * existing panels — no quote, execute, fee or CCTP logic lives here. The body scrolls inside the sheet and the mounted panel's primary
 * button is pinned to the bottom of that scroll area (see .transfer-sheet-body in globals.css).
 */
export function TransferSheet({ kind, onClose }: { kind: TransferSheetKind | null; onClose: () => void }) {
  // Keep the last kind while the sheet slides out, so the content doesn't change under the closing animation.
  const [shown, setShown] = useState<TransferSheetKind>(kind ?? "send");
  useEffect(() => {
    if (kind) setShown(kind);
  }, [kind]);

  const meta = SHEETS[shown];

  return (
    <HomeActionSheet
      open={kind !== null}
      title={meta.title}
      onClose={onClose}
      sheetClassName={meta.tall ? "flex flex-col h-[62dvh]" : "flex flex-col max-h-[62dvh]"}
      bodyClassName="transfer-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain"
      onBodyFocus={keepFocusedFieldVisible}
    >
      <Suspense fallback={<div className="glass-panel h-40 animate-pulse bg-white/40 dark:bg-white/5" />}>
        <Panel kind={shown} />
      </Suspense>
    </HomeActionSheet>
  );
}
