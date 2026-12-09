"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccount } from "wagmi";
import { QRCodeSVG } from "qrcode.react";
import clsx from "clsx";
import { Check, Copy, Share2 } from "lucide-react";
import { TOKENS, type TokenSymbol } from "@/lib/constants";
import { useMyUsername } from "@/hooks/useUsernameRegistry";
import { buildPayLink } from "@/lib/payLink";
import { shareReceipt } from "@/lib/share";
import { notify } from "@/lib/notify";
import { TokenIcon } from "@/components/TokenIcon";
import { UsernameCard } from "@/components/transfer/UsernameCard";

const REQUEST_TOKENS: TokenSymbol[] = ["USDC", "EURC"];

/** "Request money": your @username pay link with an optional amount and note, as a QR code you can show, copy or share. */
export function RequestPanel() {
  const { address } = useAccount();
  const { data: username, isLoading } = useMyUsername();
  const [amount, setAmount] = useState("");
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  // The link needs the page origin, which only exists in the browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const name = typeof username === "string" && username ? username : null;
  const link = useMemo(
    () => (mounted && name ? buildPayLink({ username: name, amount, token, note }) : ""),
    [mounted, name, amount, token, note]
  );

  if (!address) return null;

  if (isLoading) return <div className="glass-panel h-40 animate-pulse bg-white/40 dark:bg-white/5" />;

  // A pay link is built on a username, so register one first.
  if (!name) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-ink-muted text-pretty">
          Pick a username to get a personal pay link like <span className="font-semibold text-ink-light dark:text-ink-dark">/@yourname</span>. Anyone can open it and pay you.
        </p>
        <UsernameCard />
      </div>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      notify({ category: "system", title: "Couldn't copy", message: "Select the link and copy it manually." });
    }
  }

  const amountNum = Number(amount);
  const requestLine = amountNum > 0 ? `Pay me ${amount} ${token} on vLitePay` : "Pay me on vLitePay";

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] p-4 flex flex-col items-center gap-3">
        <div className="rounded-2xl bg-white p-3 shadow-card">
          {link ? <QRCodeSVG value={link} size={176} level="M" /> : <div className="h-[176px] w-[176px]" />}
        </div>
        <div className="text-center">
          <p className="font-semibold">@{name}</p>
          {amountNum > 0 && (
            <p className="stat-mono text-sm text-ink-muted">
              Requesting {amount} {token}
            </p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] p-4 space-y-3">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="request-amount" className="text-xs text-ink-muted">
              Amount (optional)
            </label>
            <div className="flex gap-1">
              {REQUEST_TOKENS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setToken(t)}
                  aria-pressed={token === t}
                  className={clsx(
                    "flex items-center gap-1.5 rounded-full px-2.5 h-8 text-xs font-semibold transition-colors",
                    token === t ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-muted"
                  )}
                >
                  <TokenIcon symbol={t} size={14} />
                  {TOKENS[t].symbol}
                </button>
              ))}
            </div>
          </div>
          <input
            id="request-amount"
            type="number"
            inputMode="decimal"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="w-full stat-mono text-2xl font-bold bg-transparent outline-none border-b-2 border-white/20 dark:border-white/10 focus:border-vlite-cyan pb-1.5"
          />
        </div>
        <div>
          <label htmlFor="request-note" className="text-xs text-ink-muted block mb-1.5">
            Note (optional)
          </label>
          <input
            id="request-note"
            value={note}
            maxLength={140}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Dinner, rent, thanks..."
            className="w-full rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          />
        </div>
      </div>

      <p className="text-xs text-ink-muted tech-mono break-all px-1">{link}</p>

      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={copy} disabled={!link} className="btn-vlite-secondary">
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <button
          type="button"
          disabled={!link}
          onClick={() => shareReceipt({ title: "vLitePay", text: requestLine, url: link })}
          className="btn-vlite-primary"
        >
          <Share2 size={16} />
          Share
        </button>
      </div>
    </div>
  );
}
