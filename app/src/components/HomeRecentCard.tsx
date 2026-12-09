"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useAccount } from "wagmi";
import { formatUnits } from "viem";
import { formatDistanceToNow } from "date-fns";
import { ArrowDownLeft, ArrowDownUp, ArrowUpRight, QrCode, Send, ShieldCheck, Smartphone } from "lucide-react";
import { useTradeHistory } from "@/hooks/useTradeHistory";
import { useNotificationStore, type StoredReceipt } from "@/store/useNotificationStore";
import { ReceiptCard } from "@/components/ReceiptCard";
import { TOKENS } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { TradeStatus } from "@/lib/types/p2p";

const P2P_STATUS_LABEL: Record<TradeStatus, string> = {
  [TradeStatus.Locked]: "In escrow",
  [TradeStatus.FiatMarked]: "Fiat sent",
  [TradeStatus.Released]: "Completed",
  [TradeStatus.Disputed]: "Disputed",
  [TradeStatus.Resolved]: "Resolved",
  [TradeStatus.Cancelled]: "Cancelled",
};

/** date-fns says "about 1 hour ago" — drop the "about", same as ActivityFeed. */
function relativeTime(ms: number): string {
  return formatDistanceToNow(ms, { addSuffix: true }).replace(/^about\s+/i, "");
}

interface RecentItem {
  key: string;
  timestamp: number;
  icon: React.ReactNode;
  iconBg: string;
  label: string;
  /** Amount + token (or a short status when the amount isn't known). */
  amount: string;
  /** Short status/time line under the label. */
  meta: string;
  /** Saved receipt, when one exists. Without it the row is not clickable. */
  receipt?: StoredReceipt;
}

/** "12.5 USDC sent to …" / "1 USDC swapped to …" / "$5.00 to +234…" → "12.5 USDC" / "1 USDC" / "$5.00". */
function parseAmount(message: string): string | null {
  const m = message.match(/^(\$?[\d.,]+)(?:\s+([A-Za-z]{2,8}))?/);
  if (!m) return null;
  return m[2] ? `${m[1]} ${m[2]}` : m[1];
}

function receiptAmount(receipt?: StoredReceipt): string | null {
  const row = receipt?.rows?.find((r) => /amount/i.test(r.label));
  return row ? String(row.value) : null;
}

/**
 * Home's "Recent" card: the last 2 transactions from data the app already keeps — saved in-app notifications (Send, CCTP, Swap,
 * Earn, Deposit, confirmed Top Up) plus the wallet's P2P trades. Same sources as Profile → History; nothing new is fetched or stored. A row opens
 * its saved receipt when there is one; otherwise it isn't clickable.
 */
export function HomeRecentCard() {
  const { address } = useAccount();
  const { trades } = useTradeHistory(address);
  const notifications = useNotificationStore((s) => s.notifications);
  const [openReceipt, setOpenReceipt] = useState<StoredReceipt | null>(null);

  useEffect(() => {
    if (!openReceipt) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenReceipt(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openReceipt]);

  const items: RecentItem[] = useMemo(() => {
    const fromNotifications: RecentItem[] = notifications.flatMap((n): RecentItem[] => {
      if (n.category === "send") {
        // "send" also carries Swap, Earn and Deposit (Buy with card) completions — told apart by title. Earn is checked first
        // because "Earn deposit complete" also contains "deposit".
        const kind = /earn/i.test(n.title) ? "earn" : /deposit/i.test(n.title) ? "deposit" : /swap/i.test(n.title) ? "swap" : "send";
        const mark = {
          earn: { icon: <ShieldCheck size={14} className="text-success" />, bg: "bg-success/15", label: "Earn" },
          deposit: { icon: <QrCode size={14} className="text-violet-400" />, bg: "bg-violet-400/15", label: "Deposit" },
          swap: { icon: <ArrowDownUp size={14} className="text-vlite-purple" />, bg: "bg-vlite-purple/15", label: "Swap" },
          send: { icon: <Send size={14} className="text-vlite-cyan" />, bg: "bg-vlite-cyan/15", label: "Send" },
        }[kind];
        return [
          {
            key: `n-${n.id}`,
            timestamp: n.timestamp,
            icon: mark.icon,
            iconBg: mark.bg,
            label: mark.label,
            amount: parseAmount(n.message) ?? receiptAmount(n.receipt) ?? "Completed",
            meta: relativeTime(n.timestamp),
            receipt: n.receipt,
          },
        ];
      }
      // Top Up: only the provider-confirmed entry (it carries the receipt) — not the earlier "submitted"/"failed" notices.
      if (n.category === "airtime" && n.receipt) {
        return [
          {
            key: `n-${n.id}`,
            timestamp: n.timestamp,
            icon: <Smartphone size={14} className="text-vlite-gold" />,
            iconBg: "bg-vlite-gold/15",
            label: "Top Up",
            amount: receiptAmount(n.receipt) ?? "Completed",
            meta: relativeTime(n.timestamp),
            receipt: n.receipt,
          },
        ];
      }
      return [];
    });

    const fromTrades: RecentItem[] = address
      ? trades.map((t) => {
          const token = TOKENS[t.tokenSymbol];
          const isBuyer = t.cryptoBuyer.toLowerCase() === address.toLowerCase();
          const ts = Number(t.lockedAt) * 1000;
          return {
            key: `p2p-${t.id.toString()}`,
            timestamp: ts,
            icon: isBuyer ? <ArrowDownLeft size={14} className="text-success" /> : <ArrowUpRight size={14} className="text-vlite-purple" />,
            iconBg: isBuyer ? "bg-success/15" : "bg-vlite-purple/15",
            label: isBuyer ? "P2P buy" : "P2P sell",
            amount: `${formatTokenAmount(Number(formatUnits(t.amount, token.decimals)), t.tokenSymbol)} ${t.tokenSymbol}`,
            meta: `${P2P_STATUS_LABEL[t.status]} · ${relativeTime(ts)}`,
            // P2P has no saved receipt — the live trade lives on its own page — so this row isn't clickable.
          };
        })
      : [];

    return [...fromNotifications, ...fromTrades].sort((a, b) => b.timestamp - a.timestamp).slice(0, 4);
  }, [notifications, trades, address]);

  return (
    // glass-panel = the same material as the "Your assets" list (BalanceList). The old card-frost is a dark-surface card whose light-theme
    // fill is a flat grey (bg-black/40) with forced light text; in dark theme the two classes resolve to the same fill/border/blur.
    <div className="glass-panel p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold">Recent activity</p>
        {items.length > 0 && (
          <Link href="/profile" className="text-xs font-semibold text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors">
            See all
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-ink-muted text-center py-3">Nothing yet. Your sends, swaps and trades will show up here.</p>
      ) : (
        <div className="space-y-1 -mx-2">
          {items.map((item) => {
            const body = (
              <>
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 ${item.iconBg}`}>{item.icon}</div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{item.label}</p>
                    <p className="text-[11px] text-ink-muted truncate">{item.meta}</p>
                  </div>
                </div>
                <span className="text-sm font-medium shrink-0 pl-2">{item.amount}</span>
              </>
            );
            const rowClass = "flex items-center justify-between w-full text-left rounded-xl px-2 py-2 min-h-[48px]";
            return item.receipt ? (
              <button
                key={item.key}
                type="button"
                onClick={() => setOpenReceipt(item.receipt!)}
                className={`${rowClass} hover:bg-white/40 dark:hover:bg-white/5 active:opacity-70 transition-colors`}
              >
                {body}
              </button>
            ) : (
              <div key={item.key} className={rowClass}>
                {body}
              </div>
            );
          })}
        </div>
      )}

      {openReceipt &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            onClick={() => setOpenReceipt(null)}
          >
            <div className="w-full max-w-sm my-auto" onClick={(e) => e.stopPropagation()}>
              <ReceiptCard
                {...openReceipt}
                // No fee line on a reopened receipt, whatever was saved.
                rows={openReceipt.rows?.filter((r) => !/fee/i.test(r.label))}
                onDone={() => setOpenReceipt(null)}
                doneLabel="Close"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
