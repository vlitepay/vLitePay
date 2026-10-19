"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import clsx from "clsx";
import { Check, ChevronDown } from "lucide-react";
import { isAddress, formatUnits, parseUnits } from "viem";
import { useReadContract } from "wagmi";
import { CIRCLE_WALLET_CHAINS, CONTRACTS, GAS_NOT_SPONSORED_NOTE, gasNoteFor } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";
import { useChainUsdcBalances } from "@/hooks/useChainUsdcBalances";
import { sendUsdcFromChainWallet } from "@/lib/circleChainSend";
import { describeWalletWriteError } from "@/lib/circleErrors";
import { TokenIcon } from "@/components/TokenIcon";

// Treasury for the send fee on these chains: configuration, never a hardcoded address. Referenced literally so Next inlines it.
const TREASURY_ADDRESS = process.env.NEXT_PUBLIC_TREASURY_ADDRESS;

// The chain logos the app already ships in /public/chains (same files ChainSelector uses).
const CHAIN_LOGO_SRC: Record<string, string> = {
  base_sepolia: "/chains/base.png",
  arbitrum_sepolia: "/chains/arbitrum.svg",
  ethereum_sepolia: "/chains/ethereum.svg",
  avalanche_fuji: "/chains/avalanche.svg",
};

const rowCardClass =
  "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl";

const inputClass =
  "w-full rounded-xl px-3 py-2 bg-white/60 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan";

const AMOUNT_RE = /^\d*\.?\d{0,6}$/;

/** Same source Arc Send uses for its fee: P2PEscrow.sendFeeBps (25 until it loads, as Arc Send does). */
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

/** Circle's failure text -> something readable. A missing-gas failure always says the one fixed line. */
function describeChainSendError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err ?? "");
  if (/native[\s_-]*token|insufficient funds|\bgas\b/i.test(message)) return GAS_NOT_SPONSORED_NOTE;
  if (/insufficient[\s_-]*token/i.test(message)) return "Not enough USDC on this chain.";
  // Rejection, stale-session wording and viem's debug dump all go through the one shared mapper.
  return describeWalletWriteError(err, "Couldn't complete this transfer.");
}

function shortHash(hash: string) {
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

type Chain = (typeof CIRCLE_WALLET_CHAINS)[number];

function ChainLogo({ chainKey, size }: { chainKey: string; size: number }) {
  const src = CHAIN_LOGO_SRC[chainKey];
  if (!src) return null;
  return (
    <span className="shrink-0 inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <Image src={src} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size }} />
    </span>
  );
}

/**
 * Send tab → "Other chains": a chain dropdown (same style as the Send tab's destination-chain selector) over Base /
 * Arbitrum / Ethereum Sepolia and Avalanche Fuji, each at that chain's own Circle wallet address (NOT the Arc address).
 * The selected chain stays in the trigger (logo, name, USDC balance); picking one shows its Address + Amount form right
 * under it. Same fee as Arc Send; gas is only ever a warning. Balances and sending only.
 */
export function OtherChainsPanel() {
  const { isCircle, wallets, balances, loading, refresh } = useChainUsdcBalances();
  const sendFeeBps = useSendFeeBps();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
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

  // Only Circle sessions have these per-chain wallets; other wallets get a short pointer instead of a blank view.
  if (!isCircle) {
    return (
      <div className="glass-panel-flush rounded-xl p-4 text-sm text-ink-muted">
        Other-chain wallets come with email or Google sign-in. To send USDC to another chain from this wallet, use the Arc tab and pick the destination chain.
      </div>
    );
  }

  const selected = CIRCLE_WALLET_CHAINS.find((c) => c.key === selectedKey) ?? null;

  function balanceFor(chain: Chain) {
    const row = balances.find((b) => b.circleBlockchain === chain.circleBlockchain);
    const balance = row?.balance ?? null;
    return loading && !row ? "…" : balance === null ? "—" : Number(balance).toLocaleString("en-US", { maximumFractionDigits: 6 });
  }

  return (
    <div className="space-y-3">
      <div ref={triggerWrapRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full glass-panel-flush rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-white/10 transition"
        >
          {selected ? (
            <>
              <span className="flex items-center gap-2 text-sm font-medium min-w-0">
                <ChainLogo chainKey={selected.key} size={22} />
                <span className="truncate">{selected.label}</span>
              </span>
              <span className="flex items-center gap-3 shrink-0">
                <span className="flex items-center gap-1.5">
                  <TokenIcon symbol="USDC" size={16} />
                  <span className="stat-mono text-sm font-semibold">{balanceFor(selected)}</span>
                </span>
                <ChevronDown size={15} className={clsx("text-ink-muted transition-transform", open && "rotate-180")} />
              </span>
            </>
          ) : (
            <>
              <span className="text-sm text-ink-muted">Select a chain</span>
              <ChevronDown size={15} className={clsx("text-ink-muted transition-transform", open && "rotate-180")} />
            </>
          )}
        </button>

        {open &&
          menuRect &&
          createPortal(
            <AnimatePresence>
              <div key="other-chains-backdrop" className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
              <motion.div
                key="other-chains-menu"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                style={{ position: "fixed", top: menuRect.top, left: menuRect.left, width: menuRect.width }}
                className="menu-panel z-50 overflow-hidden py-1"
              >
                {CIRCLE_WALLET_CHAINS.map((chain) => (
                  <button
                    key={chain.key}
                    type="button"
                    onClick={() => {
                      setSelectedKey(chain.key);
                      setOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-sm hover:bg-white/40 dark:hover:bg-white/5 transition"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ChainLogo chainKey={chain.key} size={22} />
                      <span className="truncate">{chain.label}</span>
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="stat-mono text-xs text-ink-muted">{balanceFor(chain)}</span>
                      {chain.key === selectedKey && <Check size={15} className="text-vlite-purple shrink-0" />}
                    </span>
                  </button>
                ))}
              </motion.div>
            </AnimatePresence>,
            document.body
          )}
      </div>

      {selected && (
        <ChainDetail
          key={selected.key}
          chain={selected}
          walletId={wallets[selected.circleBlockchain]?.id ?? null}
          address={wallets[selected.circleBlockchain]?.address ?? null}
          balance={balances.find((b) => b.circleBlockchain === selected.circleBlockchain)?.balance ?? null}
          sendFeeBps={sendFeeBps}
          onSent={refresh}
        />
      )}
    </div>
  );
}

function ChainDetail({
  chain,
  walletId,
  address,
  balance,
  sendFeeBps,
  onSent,
}: {
  chain: Chain;
  walletId: string | null;
  address: string | null;
  balance: string | null;
  sendFeeBps: number;
  onSent: () => void;
}) {
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ amount: string; hash: string; feeNote?: string } | null>(null);

  const gasNote = gasNoteFor(chain.circleBlockchain);

  // Same fee as Arc Send: fee = amount * feeBps / 10000, recipient gets amount - fee.
  const units = toUnits(amount);
  const fee = units !== null ? (units * BigInt(sendFeeBps)) / 10_000n : null;
  const net = units !== null && fee !== null ? units - fee : null;

  async function handleSend() {
    setError(null);
    setReceipt(null);
    if (!walletId || !address) return setError("No wallet on this chain yet.");
    if (!isAddress(to)) return setError("Enter a valid address.");
    if (to.toLowerCase() === address.toLowerCase()) return setError("That is this wallet's own address.");
    if (units === null || fee === null || net === null) return setError("Enter an amount.");
    if (balance !== null && units > parseUnits(balance, 6)) return setError("Not enough USDC on this chain.");
    if (fee > 0n && !(TREASURY_ADDRESS && isAddress(TREASURY_ADDRESS))) {
      return setError("The fee address isn't configured, so nothing was sent.");
    }

    setBusy(true);
    try {
      // 1) the recipient's amount, 2) the fee to the treasury (two confirmations; the fee goes second so a failed fee never strands the send).
      const hash = await sendUsdcFromChainWallet({ walletId, usdc: chain.usdc, to: to as `0x${string}`, amountUnits: net });
      let feeNote: string | undefined;
      if (fee > 0n) {
        try {
          await sendUsdcFromChainWallet({ walletId, usdc: chain.usdc, to: TREASURY_ADDRESS as `0x${string}`, amountUnits: fee });
        } catch (feeErr) {
          feeNote = `The fee transfer didn't complete: ${describeChainSendError(feeErr)}`;
        }
      }
      setReceipt({ amount: fmt(net), hash, feeNote });
      setTo("");
      setAmount("");
      onSent();
    } catch (err) {
      setError(describeChainSendError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={clsx(rowCardClass, "p-3.5 space-y-3")}>
      <div className="space-y-1.5">
          <input
            value={to}
            onChange={(e) => setTo(e.target.value.trim())}
            placeholder="Address (0x…)"
            autoComplete="off"
            className={clsx(inputClass, "stat-mono")}
          />
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="Amount (USDC)"
            className={clsx(inputClass, "stat-mono")}
          />
          {units !== null && fee !== null && net !== null && (
            <div className="text-xs text-ink-muted stat-mono space-y-0.5">
              <div className="flex justify-between">
                <span>Fee ({(sendFeeBps / 100).toFixed(2)}%)</span>
                <span>{fmt(fee)} USDC</span>
              </div>
              <div className="flex justify-between font-semibold text-ink-light dark:text-ink-dark">
                <span>Recipient receives</span>
                <span>{fmt(net)} USDC</span>
              </div>
            </div>
          )}
          <button onClick={handleSend} disabled={busy || !walletId} className="btn-vlite-primary w-full !py-2 text-sm">
            {busy ? "Confirming…" : "Send"}
          </button>
        </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {receipt && (
        <div className="rounded-xl bg-success/10 p-3 text-xs space-y-1">
          <p className="font-semibold text-success">Sent</p>
          <div className="flex justify-between">
            <span className="text-ink-muted">Amount</span>
            <span className="stat-mono">{receipt.amount} USDC</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-muted">Chain</span>
            <span>{chain.label}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-ink-muted">Tx</span>
            <a
              href={`${chain.explorerTxUrl}${receipt.hash}`}
              target="_blank"
              rel="noreferrer"
              className="stat-mono text-vlite-purple dark:text-vlite-cyan underline"
            >
              {shortHash(receipt.hash)}
            </a>
          </div>
          {receipt.feeNote && <p className="text-warning">{receipt.feeNote}</p>}
        </div>
      )}

      {/* Warning only — never disables a button. */}
      <p className={clsx("text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>{gasNote ?? "Gas is sponsored on this chain."}</p>
    </div>
  );
}
