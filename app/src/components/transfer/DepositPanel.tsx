"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Check, ChevronDown, CreditCard } from "lucide-react";
import clsx from "clsx";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { TokenIcon } from "@/components/TokenIcon";
import { useMyUsername } from "@/hooks/useUsernameRegistry";
import { BrandMark } from "@/components/BrandMark";
import { BuyWithCardSheet } from "@/components/transfer/BuyWithCardSheet";

export function DepositPanel() {
  const { address } = useAccount();
  const { data: username } = useMyUsername();
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (!pickerRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [menuOpen]);

  function copy() {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!address) {
    return <div className="glass-panel p-8 text-center text-sm text-ink-muted">Connect your wallet to deposit.</div>;
  }

  // Same card treatment and gap as the Swap screen: no inset top-edge line.
  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  return (
    <div className="flex flex-col gap-4 text-center">
      {/* Card 1 — Receive */}
      <div className={clsx(cardClass, "z-20 space-y-4")}>
      <div ref={pickerRef} className="relative flex justify-center">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={menuOpen}
          className="glass-panel-flush rounded-2xl pl-2.5 pr-2 py-1.5 flex items-center gap-2"
        >
          <TokenIcon symbol={token} size={24} />
          <span className="font-semibold text-sm">{token}</span>
          <ChevronDown size={16} className={clsx("text-ink-muted transition-transform", menuOpen && "rotate-180")} />
        </button>
        {menuOpen && (
          <div className="menu-panel absolute left-1/2 -translate-x-1/2 top-full mt-2 z-30 w-44 p-1 space-y-0.5 text-left" role="listbox">
            {(Object.keys(TOKENS) as TokenSymbol[]).map((t) => (
              <button
                key={t}
                type="button"
                role="option"
                aria-selected={token === t}
                onClick={() => {
                  setToken(t);
                  setMenuOpen(false);
                }}
                className={clsx(
                  "w-full rounded-xl px-3 py-2 flex items-center gap-2 text-sm font-semibold transition-colors",
                  token === t ? "bg-vlite-navy-light text-white" : "hover:bg-black/5 dark:hover:bg-white/10"
                )}
              >
                <TokenIcon symbol={t} size={20} />
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative inline-block mx-auto p-4 rounded-3xl bg-white">
        <QRCodeSVG value={address} size={200} fgColor="#0B0E1A" bgColor="#FFFFFF" level="M" />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="bg-white rounded-xl p-1 shadow-lg">
            <BrandMark size={32} />
          </div>
        </div>
      </div>

      <div>
        {username && <p className="font-semibold">@{username}</p>}
        <p className="tech-mono text-sm text-ink-muted break-all mt-1">{address}</p>
      </div>

      <button onClick={copy} className="btn-vlite-secondary mx-auto !py-2 text-sm">
        {copied ? <Check size={15} className="text-success" /> : <Copy size={15} />}
        {copied ? "Copied" : "Copy address"}
      </button>
      </div>

      {/* Buy with card — opens the shared on-ramp bottom sheet (sandbox) */}
      <button type="button" onClick={() => setBuyOpen(true)} className="btn-vlite-primary w-full">
        <CreditCard size={16} />
        Buy with card
      </button>
      <BuyWithCardSheet open={buyOpen} onClose={() => setBuyOpen(false)} />

      {/* Card 2 — Warning */}
      <div className={clsx(cardClass, "z-10")}>
        <p className="text-[11px] text-ink-muted">
          Only send {token} on <span className="font-medium">Arc Testnet</span> to this address. Sending other assets or
          networks may result in permanent loss.
        </p>
      </div>
    </div>
  );
}
