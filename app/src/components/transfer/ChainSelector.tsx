"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { Zap, ChevronDown, Check } from "lucide-react";
import { CCTP_CHAINS } from "@/lib/constants";

/**
 * Small colored-badge "logos" per chain — text/symbol glyphs rather than
 * image assets. Used as the fallback below for any chain that doesn't have
 * a real logo file in CHAIN_LOGO_SRC (currently none — all five CCTP_CHAINS
 * have one — but this keeps a graceful per-row fallback if a chain is ever
 * added here without a matching asset).
 */
const CHAIN_BADGE: Record<string, { glyph: string; color: string }> = {
  arc: { glyph: "A", color: "#6366F1" },
  base_sepolia: { glyph: "B", color: "#0052FF" },
  arbitrum_sepolia: { glyph: "Ar", color: "#28A0F0" },
  ethereum_sepolia: { glyph: "Ξ", color: "#627EEA" },
  avalanche_fuji: { glyph: "▲", color: "#E84142" },
};

/**
 * Real chain logos, provided as-is in /public/chains/ — base.png is a PNG,
 * the rest are SVGs; neither is converted. Used in place of CHAIN_BADGE's
 * letter glyph for any chainKey listed here.
 */
const CHAIN_LOGO_SRC: Record<string, string> = {
  arc: "/chains/arc.svg",
  base_sepolia: "/chains/base.png",
  arbitrum_sepolia: "/chains/arbitrum.svg",
  ethereum_sepolia: "/chains/ethereum.svg",
  avalanche_fuji: "/chains/avalanche.svg",
};

function ChainBadge({ chainKey, size = 20 }: { chainKey: string; size?: number }) {
  const logoSrc = CHAIN_LOGO_SRC[chainKey];
  if (logoSrc) {
    return (
      <span className="shrink-0 inline-flex items-center justify-center" style={{ width: size, height: size }}>
        <Image
          src={logoSrc}
          alt={chainKey}
          width={size}
          height={size}
          className="object-contain"
          style={{ width: size, height: size }}
          loading="eager"
          decoding="sync"
          unoptimized
        />
      </span>
    );
  }

  const badge = CHAIN_BADGE[chainKey] ?? { glyph: "?", color: "#94A3B8" };
  return (
    <span
      className="rounded-full flex items-center justify-center text-white font-semibold shrink-0"
      style={{ backgroundColor: badge.color, width: size, height: size, fontSize: size * 0.5 }}
    >
      {badge.glyph}
    </span>
  );
}

export function ChainSelector({ value, onChange }: { value: string; onChange: (key: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = CCTP_CHAINS.find((c) => c.key === value) ?? CCTP_CHAINS[0];

  // Portaled to document.body (position: fixed, computed from the trigger's
  // own rect) — same rect-tracking pattern as GlobalReferenceRateCard's
  // currency picker — so the list floats over Amount/fee below it instead
  // of being clipped by, or visually blended into, an ancestor card.
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const [menuRect, setMenuRect] = useState<{ top: number; left: number; width: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    function updateRect() {
      const rect = triggerWrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuRect({ top: rect.bottom + 8, left: rect.left, width: rect.width });
    }
    updateRect();
    window.addEventListener("resize", updateRect);
    window.addEventListener("scroll", updateRect, true);
    return () => {
      window.removeEventListener("resize", updateRect);
      window.removeEventListener("scroll", updateRect, true);
    };
  }, [open]);

  return (
    <div>
      <label className="text-xs text-ink-muted mb-1.5 flex items-center gap-1.5">
        <Zap size={12} className="text-vlite-gold" /> Destination chain
      </label>

      <div ref={triggerWrapRef} className="relative">
        <button
          onClick={() => setOpen((v) => !v)}
          className="w-full glass-panel-flush rounded-xl px-3 py-2.5 flex items-center justify-between hover:bg-white/60 dark:hover:bg-white/10 transition"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <ChainBadge chainKey={selected.key} />
            {selected.label}
          </span>
          <ChevronDown size={15} className={clsx("text-ink-muted transition-transform", open && "rotate-180")} />
        </button>

        {open &&
          menuRect &&
          createPortal(
            <AnimatePresence>
              {/* z-[90]/z-[100]: above the Transfer bottom sheets (HomeActionSheet's root is z-[80]) — at z-40/z-50 the list opened UNDER the sheet. */}
              <div key="chain-selector-backdrop" className="fixed inset-0 z-[90]" onClick={() => setOpen(false)} />
              <motion.div
                key="chain-selector-menu"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                style={{ position: "fixed", top: menuRect.top, left: menuRect.left, width: menuRect.width }}
                className="menu-panel z-[100] overflow-hidden py-1"
              >
                {CCTP_CHAINS.map((chain) => (
                  <button
                    key={chain.key}
                    onClick={() => {
                      onChange(chain.key);
                      setOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-white/40 dark:hover:bg-white/5 transition"
                  >
                    <span className="flex items-center gap-2">
                      <ChainBadge chainKey={chain.key} />
                      {chain.label}
                    </span>
                    {chain.key === value && <Check size={15} className="text-vlite-purple shrink-0" />}
                  </button>
                ))}
              </motion.div>
            </AnimatePresence>,
            document.body
          )}
      </div>

      {value !== "arc" && (
        <p className="text-[11px] text-ink-muted mt-2 bg-white/40 dark:bg-white/5 rounded-xl px-3 py-2">
          Cross-chain sends use Circle's CCTP: USDC is burned on Arc and minted natively on the destination chain.
          USDC-only — EURC and cirBTC always stay on Arc.
        </p>
      )}
    </div>
  );
}
