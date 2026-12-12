"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import clsx from "clsx";
import { Check, ChevronDown, Fuel } from "lucide-react";
import { isAddress, formatUnits, parseUnits } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { CIRCLE_WALLET_CHAINS, CONTRACTS, GAS_NOT_SPONSORED_NOTE, gasNoteFor } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";
import { useChainUsdcBalances } from "@/hooks/useChainUsdcBalances";
import { sendUsdcFromChainWallet } from "@/lib/circleChainSend";
import { describeWalletWriteError } from "@/lib/circleErrors";
import { TokenIcon } from "@/components/TokenIcon";
import { RecipientInput } from "./RecipientInput";
import { ReceiptCard } from "@/components/ReceiptCard";
import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { notify } from "@/lib/notify";

const TREASURY_ADDRESS = process.env.NEXT_PUBLIC_TREASURY_ADDRESS;

const CHAIN_LOGO_SRC: Record<string, string> = {
  base_sepolia: "/chains/base.png",
  arbitrum_sepolia: "/chains/arbitrum.svg",
  ethereum_sepolia: "/chains/ethereum.svg",
  avalanche_fuji: "/chains/avalanche.svg",
  arc: "/chains/arc.svg",
};

const cardClass =
  "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

const CHAIN_ORDER = ["base_sepolia", "arbitrum_sepolia", "ethereum_sepolia", "avalanche_fuji"] as const;
const DEFAULT_CHAIN_KEY = "base_sepolia";
const AMOUNT_RE = /^\d*\.?\d{0,6}$/;

function useSendFeeBps(): number {
  const { data } = useReadContract({
    address: CONTRACTS.p2pEscrow,
    abi: p2pEscrowAbi,
    functionName: "sendFeeBps",
    query: { enabled: !!CONTRACTS.p2pEscrow },
  });
  return data ? Number(data) : 25;
}

function toUnits(value: string): bigint | null {
  if (!AMOUNT_RE.test(value) || value === "" || value === ".") return null;
  try {
    const units = parseUnits(value, 6);
    return units > 0n ? units : null;
  } catch {
    return null;
  }
}

function fmt(units: bigint): string {
  return Number(formatUnits(units, 6)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

function describeChainSendError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (/native[\s_-]*token|insufficient funds|\bgas\b/i.test(message)) return GAS_NOT_SPONSORED_NOTE;
  if (/insufficient[\s_-]*token/i.test(message)) return "Not enough USDC on this chain.";
  return describeWalletWriteError(err, "Couldn't complete this transfer.");
}

function ChainLogo({ chainKey, size }: { chainKey: string; size: number }) {
  const src = CHAIN_LOGO_SRC[chainKey];
  if (!src) return null;
  return (
    <span className="shrink-0 inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <Image src={src} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size }} loading="eager" decoding="sync" unoptimized />
    </span>
  );
}

type Chain = (typeof CIRCLE_WALLET_CHAINS)[number];

const ORDERED_CHAINS: Chain[] = [
  ...CHAIN_ORDER.map((k) => CIRCLE_WALLET_CHAINS.find((c) => c.key === k)).filter((c): c is Chain => !!c),
  ...CIRCLE_WALLET_CHAINS.filter((c) => !(CHAIN_ORDER as readonly string[]).includes(c.key)),
];

/** Send USDC from the user's Circle wallet on another chain to someone else. Self-bridge lives under Move across networks. */
export function OtherChainsPanel() {
  const { address: arcAddress } = useAccount();
  const { isCircle, wallets, balances, loading, refresh } = useChainUsdcBalances();
  const sendFeeBps = useSendFeeBps();
  const [selectedKey, setSelectedKey] = useState<string>(DEFAULT_CHAIN_KEY);
  const [open, setOpen] = useState(false);
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const [menuRect, setMenuRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const [recipientInput, setRecipientInput] = useState("");
  const [resolvedAddress, setResolvedAddress] = useState<`0x${string}` | null>(null);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ amount: string; hash: string; to: string; chain: Chain; feeNote?: string } | null>(null);
  const [reviewing, setReviewing] = useState(false);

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

  if (!isCircle) {
    return (
      <div className="glass-panel-flush rounded-xl p-4 text-sm text-ink-muted">
        Other-chain wallets come with email or Google sign-in. To send USDC to another chain from Arc, use Send and pick the destination chain.
      </div>
    );
  }

  if (receipt) {
    const explorerUrl = `${receipt.chain.explorerTxUrl}${receipt.hash}`;
    return (
      <ReceiptCard
        status="success"
        title="Sent!"
        rows={[
          { label: "To", value: receipt.to },
          { label: "Amount", value: `${receipt.amount} USDC` },
          { label: "Destination", value: receipt.chain.label },
          { label: "Status", value: "Confirmed" },
        ]}
        explorerUrl={explorerUrl}
        explorerLabel={`View on ${receipt.chain.label} Explorer`}
        shareTitle="vLitePay transfer"
        shareText={`Sent ${receipt.amount} USDC to ${receipt.to} on ${receipt.chain.label} via vLitePay`}
        shareUrl={explorerUrl}
        footerNote={receipt.feeNote}
        onDone={() => setReceipt(null)}
        doneLabel="Send another"
      />
    );
  }

  const selected = ORDERED_CHAINS.find((c) => c.key === selectedKey) ?? ORDERED_CHAINS[0];
  const chainWallet = wallets[selected.circleBlockchain];
  const walletId = chainWallet?.id ?? null;
  const chainAddress = chainWallet?.address ?? null;
  const balance = balances.find((b) => b.circleBlockchain === selected.circleBlockchain)?.balance ?? null;

  function balanceFor(chain: Chain) {
    const row = balances.find((b) => b.circleBlockchain === chain.circleBlockchain);
    const bal = row?.balance ?? null;
    return loading && !row ? "…" : bal === null ? "-" : Number(bal).toLocaleString("en-US", { maximumFractionDigits: 6 });
  }

  const units = toUnits(amount);
  const fee = units !== null ? (units * BigInt(sendFeeBps)) / 10_000n : null;
  const net = units !== null && fee !== null ? units - fee : null;
  const isSelfSend =
    !!resolvedAddress &&
    ((!!arcAddress && resolvedAddress.toLowerCase() === arcAddress.toLowerCase()) ||
      (!!chainAddress && resolvedAddress.toLowerCase() === chainAddress.toLowerCase()));
  const enoughBalance = balance === null || units === null || units <= parseUnits(balance, 6);
  const valid = !!resolvedAddress && units !== null && enoughBalance && !isSelfSend && !!walletId;
  const gasNote = gasNoteFor(selected.circleBlockchain);

  async function handleSend() {
    setError(null);
    setReceipt(null);
    if (!walletId || !chainAddress) return setError("No wallet on this chain yet.");
    if (!resolvedAddress) return setError("Enter a valid recipient.");
    if (isSelfSend) return setError("You can't send to yourself.");
    if (units === null || fee === null || net === null) return setError("Enter an amount.");
    if (balance !== null && units > parseUnits(balance, 6)) return setError("Not enough USDC on this chain.");
    if (fee > 0n && !(TREASURY_ADDRESS && isAddress(TREASURY_ADDRESS))) {
      return setError("The fee address isn't configured, so nothing was sent.");
    }
    setBusy(true);
    try {
      const hash = await sendUsdcFromChainWallet({ walletId, usdc: selected.usdc, to: resolvedAddress, amountUnits: net });
      let feeNote: string | undefined;
      if (fee > 0n) {
        try {
          await sendUsdcFromChainWallet({ walletId, usdc: selected.usdc, to: TREASURY_ADDRESS as `0x${string}`, amountUnits: fee });
        } catch (feeErr) {
          feeNote = `The fee transfer didn't complete: ${describeChainSendError(feeErr)}`;
        }
      }
      const to = recipientInput.trim().toLowerCase().startsWith("0x")
        ? `${resolvedAddress.slice(0, 6)}…${resolvedAddress.slice(-4)}`
        : recipientInput.trim() || `${resolvedAddress.slice(0, 6)}…${resolvedAddress.slice(-4)}`;
      setReceipt({ amount: fmt(net), hash, to, chain: selected, feeNote });
      notify({
        category: "send",
        title: "Transfer sent",
        message: `${fmt(net)} USDC sent to ${to} on ${selected.label}.`,
        href: "/transfer",
        receipt: {
          status: "success",
          title: "Sent!",
          rows: [
            { label: "To", value: to },
            { label: "Amount", value: `${fmt(net)} USDC` },
            { label: "Destination", value: selected.label },
            { label: "Status", value: "Confirmed" },
          ],
          explorerUrl: `${selected.explorerTxUrl}${hash}`,
          explorerLabel: `View on ${selected.label} Explorer`,
          shareTitle: "vLitePay transfer",
          shareText: `Sent ${fmt(net)} USDC to ${to} on ${selected.label} via vLitePay`,
          shareUrl: `${selected.explorerTxUrl}${hash}`,
        },
      });
      setRecipientInput("");
      setAmount("");
      setReviewing(false);
      refresh();
    } catch (err) {
      setError(describeChainSendError(err));
    } finally {
      setBusy(false);
    }
  }

  if (reviewing && valid && units !== null) {
    const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
    const recipientLabel = resolvedAddress
      ? recipientInput.trim() && !recipientInput.trim().toLowerCase().startsWith("0x")
        ? recipientInput.trim()
        : shortAddr(resolvedAddress)
      : "";
    return (
      <div className="space-y-4">
        <div className={clsx(cardClass, "text-center space-y-1")}>
          <p className="text-xs text-ink-muted">{"You're sending"}</p>
          <p className="stat-mono text-4xl font-bold tracking-[-0.03em]">{fmt(units)} USDC</p>
        </div>
        <div className={clsx(cardClass, "text-sm space-y-2")}>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">To</span>
            <span className="font-semibold text-right break-all">{recipientLabel}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Network</span>
            <span className="font-medium">{selected.label}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Fee ({(sendFeeBps / 100).toFixed(2)}%)</span>
            <span className="stat-mono">{fmt(fee ?? 0n)} USDC</span>
          </div>
          <div className="flex justify-between gap-3 border-t border-black/[0.06] dark:border-white/10 pt-2 font-semibold">
            <span>Recipient receives</span>
            <span className="stat-mono">{fmt(net !== null && net > 0n ? net : 0n)} USDC</span>
          </div>
        </div>
        <ErrorNotice message={error} />
        <div className="grid grid-cols-3 gap-3">
          <button type="button" onClick={() => setReviewing(false)} disabled={busy} className="btn-vlite-secondary">
            Back
          </button>
          <button type="button" onClick={handleSend} disabled={busy} className="btn-vlite-primary col-span-2">
            {busy ? "Confirming send…" : "Confirm and send"}
          </button>
        </div>
        <p className={clsx("flex items-center justify-center gap-1.5 text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>
          <Fuel size={11} aria-hidden />
          {gasNote ?? "Gas is free on this network."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4">
        <div className={clsx(cardClass, "z-30")}>
          <RecipientInput value={recipientInput} onChange={setRecipientInput} onResolvedAddress={setResolvedAddress} />
        </div>

        <div className={clsx(cardClass, "z-20 space-y-4")}>
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs text-ink-muted">Token</label>
            <div className="glass-panel-flush rounded-2xl pl-2.5 pr-2 py-1.5 flex items-center gap-2">
              <TokenIcon symbol="USDC" size={24} />
              <span className="font-semibold text-sm">USDC</span>
            </div>
          </div>

          <div>
            <label className="text-xs text-ink-muted mb-1.5 block">Chain</label>
            <div ref={triggerWrapRef} className="relative">
              <button type="button" onClick={() => setOpen((v) => !v)} className="w-full glass-panel-flush rounded-2xl px-3 py-2.5 flex items-center gap-2 text-left">
                <ChainLogo chainKey={selected.key} size={22} />
                <span className="font-semibold text-sm flex-1">{selected.label}</span>
                <span className="stat-mono text-xs text-ink-muted">{balanceFor(selected)}</span>
                <ChevronDown size={16} className={clsx("text-ink-muted transition-transform", open && "rotate-180")} />
              </button>
              {open &&
                menuRect &&
                createPortal(
                  <AnimatePresence>
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.97 }}
                      transition={{ duration: 0.12 }}
                      style={{ position: "fixed", top: menuRect.top, left: menuRect.left, width: menuRect.width, zIndex: 80 }}
                      className="menu-panel p-1.5 max-h-64 overflow-y-auto"
                    >
                      {ORDERED_CHAINS.map((chain) => (
                        <button
                          key={chain.key}
                          type="button"
                          onClick={() => {
                            setSelectedKey(chain.key);
                            setOpen(false);
                          }}
                          className={clsx(
                            "w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-left transition-colors",
                            chain.key === selected.key ? "bg-vlite-navy-light text-white font-semibold" : "hover:bg-white/60 dark:hover:bg-white/10"
                          )}
                        >
                          <ChainLogo chainKey={chain.key} size={20} />
                          <span className="flex-1">{chain.label}</span>
                          <span className="stat-mono text-xs opacity-80">{balanceFor(chain)}</span>
                          {chain.key === selected.key && <Check size={14} />}
                        </button>
                      ))}
                    </motion.div>
                  </AnimatePresence>,
                  document.body
                )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-ink-muted">Amount</label>
              <button
                type="button"
                onClick={() => balance !== null && setAmount(String(Math.floor(Number(balance) * 1e6) / 1e6))}
                className="text-xs font-semibold text-vlite-purple dark:text-vlite-cyan"
              >
                Max
              </button>
            </div>
            <input
              value={amount}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "" || AMOUNT_RE.test(v)) setAmount(v);
              }}
              inputMode="decimal"
              placeholder="0.00"
              className="stat-mono w-full border-b-2 border-white/20 bg-transparent pb-2 text-3xl font-bold outline-none focus:border-vlite-cyan dark:border-white/10"
            />
            <p className="stat-mono mt-1.5 text-xs text-ink-muted">
              Balance: {balance === null ? "-" : Number(balance).toLocaleString("en-US", { maximumFractionDigits: 6 })} USDC on {selected.label}
            </p>
          </div>

          {units !== null && units > 0n && (
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">Fee ({(sendFeeBps / 100).toFixed(2)}%)</span>
                <span className="stat-mono">{fmt(fee ?? 0n)} USDC</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Recipient receives</span>
                <span className="stat-mono">{fmt(net !== null && net > 0n ? net : 0n)} USDC</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <ErrorNotice message={error} />
      {isSelfSend && <p className="text-sm text-danger">{"You can't send to yourself."}</p>}
      <button
        type="button"
        onClick={() => {
          setError(null);
          setReviewing(true);
        }}
        disabled={!valid || busy}
        className="btn-vlite-primary w-full min-h-[52px]"
      >
        Review
      </button>
      <p className={clsx("flex items-center justify-center gap-1.5 text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>
        <Fuel size={11} aria-hidden />
        {gasNote ?? "Gas is free on this network."}
      </p>
    </div>
  );
}
