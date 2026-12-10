"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import clsx from "clsx";
import { ArrowDownUp, Banknote, Check, ChevronDown, CreditCard, Eye, EyeOff, HandCoins, Plus, QrCode, Repeat, Send, Sparkles } from "lucide-react";
import { HomeActionSheet, type SheetTile } from "@/components/HomeActionSheet";
import { BuyWithCardSheet } from "@/components/transfer/BuyWithCardSheet";
import { TransferSheet, type TransferSheetKind } from "@/components/transfer/TransferSheet";
import { AnimatedAmount } from "@/components/AnimatedAmount";
import { QuickActions, type QuickAction } from "@/components/QuickActions";
import { NetworksSheet } from "@/components/NetworksSheet";
import { NetworkLogo } from "@/components/NetworkLogo";
import { NETWORKS } from "@/lib/networks";
import { useP2PStore } from "@/store/useP2PStore";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { FIAT_CURRENCIES, TokenSymbol } from "@/lib/constants";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useDisplayCurrencyStore } from "@/store/useDisplayCurrencyStore";

interface PortfolioChartProps {
  totalUsd: number;
  balances: Record<TokenSymbol, number>;
  prices: Record<TokenSymbol, number>;
  /** Withdrawable Earn USDC position, in USD (same price as spot USDC) — omitted/0 shows no Earn slice at all. */
  earnUsdc?: number;
  /** Real whole-percentage APY of the Earn vault (e.g. 1.4 for 1.4%) — omitted/undefined shows the pill without a rate, never a guessed one. */
  earnApy?: number;
  hidden: boolean;
  onToggleHidden: () => void;
  /** Bumped by Home when a "Send again" contact is tapped: opens the Send sheet (recipient already stored in useSendPrefillStore). */
  sendRequest?: number;
}

export function PortfolioChart({ totalUsd, earnUsdc = 0, earnApy, hidden, onToggleHidden, sendRequest = 0 }: PortfolioChartProps) {
  const router = useRouter();
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const currencyRef = useRef<HTMLDivElement>(null);
  // Close the currency list on any tap/click outside it (the card is transformed by its animation, so a fixed full-screen backdrop would not cover the page).
  useEffect(() => {
    if (!currencyOpen) return;
    const onDown = (e: PointerEvent) => {
      if (currencyRef.current && !currencyRef.current.contains(e.target as Node)) setCurrencyOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [currencyOpen]);
  const setPreferredCurrency = useDisplayCurrencyStore((s) => s.setCurrency);
  // Display only; same currency/rate source as the asset rows below (hooks/useDisplayCurrency.ts).
  const { preferred: preferredCurrency, currency: displayCurrency, format: formatDisplay } = useDisplayCurrency();
  const [addOpen, setAddOpen] = useState(false);
  const [buyOpen, setBuyOpen] = useState(false);
  // Deposit / Send / Swap / Earn open the same Transfer sheets the Transfer page uses (no navigation), like Buy with card does.
  const [transferKind, setTransferKind] = useState<TransferSheetKind | null>(null);
  // The Networks sheet loads its per-network balances only once it has been opened, so Home does no extra reads until then.
  const [networksOpen, setNetworksOpen] = useState(false);
  const [networksSeen, setNetworksSeen] = useState(false);

  // A tapped "Send again" contact on Home opens Send (the recipient is already in useSendPrefillStore).
  useEffect(() => {
    if (sendRequest > 0) setTransferKind("send");
  }, [sendRequest]);

  // Only a tile navigates — the Add funds action just opens the sheet.
  const addTiles: SheetTile[] = [
    { label: "Deposit", icon: QrCode, image: "/icons/transfer/deposit.webp", tint: "text-violet-400", onSelect: () => setTransferKind("deposit") },
    {
      label: "P2P Buy",
      icon: Repeat,
      image: "/icons/transfer/p2p.webp",
      gradient: true,
      href: "/p2p",
      // Land on the Buy side of the existing P2P list.
      onSelect: () => useP2PStore.getState().setTab("buy"),
    },
    // Same shared on-ramp sheet as Transfer → Deposit (sandbox).
    { label: "Buy with card", icon: CreditCard, image: "/icons/transfer/buy-card.webp", tint: "text-vlite-purple", fullWidth: true, onSelect: () => setBuyOpen(true) },
  ];

  const actions: QuickAction[] = [
    { key: "add", label: "Add funds", icon: Plus, onClick: () => setAddOpen(true), tourKey: "add-funds", primary: true },
    {
      key: "send",
      label: "Send",
      icon: Send,
      // A plain Send from the action row starts with an empty recipient.
      onClick: () => {
        useSendPrefillStore.getState().setRecipient(null);
        setTransferKind("send");
      },
      tourKey: "transfer-funds",
    },
    { key: "request", label: "Request", icon: HandCoins, onClick: () => setTransferKind("request") },
    { key: "swap", label: "Swap", icon: ArrowDownUp, onClick: () => setTransferKind("swap") },
    {
      key: "cashout",
      label: "Cash out",
      icon: Banknote,
      onClick: () => {
        // Land on the Sell side of the existing P2P list.
        useP2PStore.getState().setTab("sell");
        router.push("/p2p");
      },
    },
  ];

  const hasEarn = earnUsdc > 0;
  // A calm second line under the hero: the dollar value when the card is shown in another currency.
  const usdText = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(totalUsd);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="glass-panel rounded-[2rem] relative overflow-hidden p-6"
    >
      <div className="portfolio-wash absolute inset-0" aria-hidden />
      {/* Top row: label + privacy toggle on the left, display currency on the right. */}
      <div className="relative flex items-center justify-between gap-3">
        <p className="text-sm text-ink-muted flex items-center gap-1.5">
          Total balance
          <button
            onClick={onToggleHidden}
            aria-label={hidden ? "Show portfolio value" : "Hide portfolio value"}
            className="h-8 w-8 -m-2 flex items-center justify-center text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors"
          >
            {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </p>

        <div className="flex items-center gap-2">
          <div className="relative" ref={currencyRef}>
            <button
              type="button"
              onClick={() => setCurrencyOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={currencyOpen}
              aria-label="Display currency"
              className="flex items-center gap-1 glass-panel-flush rounded-full px-3 h-8 text-xs font-semibold"
            >
              {displayCurrency}
              <ChevronDown size={12} className={clsx("transition-transform", currencyOpen && "rotate-180")} />
            </button>
            <AnimatePresence>
              {currencyOpen && (
                <motion.ul
                  role="listbox"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.12 }}
                  className="absolute right-0 top-full mt-1.5 z-30 w-52 max-h-48 overflow-y-auto menu-panel p-1"
                >
                  {FIAT_CURRENCIES.map((f) => (
                    <li key={f.code} role="option" aria-selected={preferredCurrency === f.code}>
                      <button
                        type="button"
                        onClick={() => {
                          setPreferredCurrency(f.code);
                          setCurrencyOpen(false);
                        }}
                        className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2.5 text-left text-sm hover:bg-white/40 dark:hover:bg-white/5"
                      >
                        <span aria-hidden>{f.flag}</span>
                        <span className="font-semibold">{f.code}</span>
                        <span className="text-xs text-ink-muted truncate">{f.label}</span>
                        {preferredCurrency === f.code && <Check size={14} className="ml-auto shrink-0 text-vlite-cyan" />}
                      </button>
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Hero amount */}
      <div className="relative mt-4">
        <p className="stat-mono text-[2.75rem] leading-none md:text-6xl font-bold tracking-[-0.035em] text-balance">
          {hidden ? "••••••" : <AnimatedAmount value={totalUsd} format={formatDisplay} splitDecimals />}
        </p>
      </div>

      {/* One quiet line: the dollar value (or a nudge when empty) and Earn. */}
      <div className="relative mt-3 flex min-h-[32px] items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm text-ink-muted stat-mono">
          {totalUsd <= 0 ? "Tap Add funds to get started." : displayCurrency !== "USD" ? (hidden ? "≈ ••••" : `≈ ${usdText}`) : ""}
        </p>
        <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setNetworksSeen(true);
            setNetworksOpen(true);
          }}
          aria-label="Networks"
          className="flex h-8 items-center gap-1.5 rounded-full glass-panel-flush pl-1.5 pr-3 text-xs font-semibold transition-opacity hover:opacity-80"
        >
          <span className="flex -space-x-1.5" aria-hidden>
            {NETWORKS.slice(0, 3).map((n) => (
              <NetworkLogo key={n.key} network={n} size={20} className="ring-2 ring-surface-light dark:ring-surface-dark-raised" />
            ))}
          </span>
          Networks
        </button>
        {/* Opens the same Earn sheet Transfer uses, right here on Home (no navigation). */}
        <button
          type="button"
          data-tour="earn"
          onClick={() => setTransferKind("earn")}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-full glass-panel-flush px-3 text-xs font-semibold text-vlite-purple dark:text-vlite-cyan transition-opacity hover:opacity-80"
        >
          <Sparkles size={12} aria-hidden />
          Earn{hasEarn && earnApy !== undefined ? <span className="stat-mono ml-0.5">{earnApy.toFixed(1)}%</span> : null}
        </button>
        </div>
      </div>

      <QuickActions actions={actions} />

      <HomeActionSheet open={addOpen} title="Add funds" tiles={addTiles} onClose={() => setAddOpen(false)} />
      <BuyWithCardSheet open={buyOpen} onClose={() => setBuyOpen(false)} />
      <TransferSheet kind={transferKind} onClose={() => setTransferKind(null)} />
      {networksSeen && (
        <NetworksSheet
          open={networksOpen}
          onClose={() => setNetworksOpen(false)}
          totalUsd={totalUsd}
          earnUsd={earnUsdc}
          hidden={hidden}
          onMove={() => {
            setNetworksOpen(false);
            setTransferKind("networks");
          }}
        />
      )}
    </motion.div>
  );
}
