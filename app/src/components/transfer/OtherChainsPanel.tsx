"use client";

import { useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { X } from "lucide-react";
import { isAddress, formatUnits, parseUnits } from "viem";
import { useReadContract } from "wagmi";
import { CIRCLE_WALLET_CHAINS, CONTRACTS, GAS_NOT_SPONSORED_NOTE, gasNoteFor } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";
import { useChainUsdcBalances } from "@/hooks/useChainUsdcBalances";
import { sendUsdcFromChainWallet } from "@/lib/circleChainSend";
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
  if (/cancel|rejected|denied/i.test(message)) return "Cancelled.";
  return message || "Couldn't complete this transfer.";
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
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
 * Send tab → "Other chains": USDC on Base / Arbitrum / Ethereum Sepolia and Avalanche Fuji, each at that chain's own Circle
 * wallet address (NOT the Arc address). Tapping a chain opens a simple detail card — chain name, balance, and one
 * "Send external" button — one at a time. Same fee as Arc Send; gas is only ever a warning. Balances and sending only:
 * nothing here relates to bank cash-out.
 */
export function OtherChainsPanel() {
  const { isCircle, wallets, balances, loading, refresh } = useChainUsdcBalances();
  const sendFeeBps = useSendFeeBps();
  const [openKey, setOpenKey] = useState<string | null>(null);

  // Only Circle sessions have these wallets.
  if (!isCircle) return null;

  const openChain = CIRCLE_WALLET_CHAINS.find((c) => c.key === openKey) ?? null;

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        {CIRCLE_WALLET_CHAINS.map((chain) => {
          const row = balances.find((b) => b.circleBlockchain === chain.circleBlockchain);
          const wallet = wallets[chain.circleBlockchain];
          const balance = row?.balance ?? null;
          const open = openKey === chain.key;
          return (
            <button
              key={chain.key}
              type="button"
              onClick={() => setOpenKey(open ? null : chain.key)}
              aria-expanded={open}
              className={clsx(
                rowCardClass,
                "w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-colors",
                open && "ring-2 ring-vlite-cyan"
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ChainLogo chainKey={chain.key} size={28} />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{chain.label}</p>
                  <p className="text-[11px] text-ink-muted stat-mono truncate">{wallet ? shortAddress(wallet.address) : "No wallet yet"}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <TokenIcon symbol="USDC" size={16} />
                <span className="stat-mono text-sm font-semibold">
                  {loading && !row ? "…" : balance === null ? "—" : Number(balance).toLocaleString("en-US", { maximumFractionDigits: 6 })}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {openChain && (
        <ChainDetail
          key={openChain.key}
          chain={openChain}
          walletId={wallets[openChain.circleBlockchain]?.id ?? null}
          address={wallets[openChain.circleBlockchain]?.address ?? null}
          balance={balances.find((b) => b.circleBlockchain === openChain.circleBlockchain)?.balance ?? null}
          sendFeeBps={sendFeeBps}
          onSent={refresh}
          onClose={() => setOpenKey(null)}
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
  onClose,
}: {
  chain: Chain;
  walletId: string | null;
  address: string | null;
  balance: string | null;
  sendFeeBps: number;
  onSent: () => void;
  onClose: () => void;
}) {
  const [sending, setSending] = useState(false); // the Send external form is revealed by the primary button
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
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <ChainLogo chainKey={chain.key} size={22} />
          <p className="text-sm font-semibold truncate">{chain.label}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5">
            <TokenIcon symbol="USDC" size={16} />
            <span className="stat-mono text-sm font-semibold">
              {balance === null ? "—" : Number(balance).toLocaleString("en-US", { maximumFractionDigits: 6 })}
            </span>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1 text-ink-muted">
            <X size={16} />
          </button>
        </div>
      </div>

      {!sending && (
        <button onClick={() => setSending(true)} className="btn-vlite-primary w-full !py-2 text-sm">
          Send external
        </button>
      )}

      {sending && (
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
            {busy ? "Confirming…" : "Confirm send"}
          </button>
        </div>
      )}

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
      {sending && <p className={clsx("text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>{gasNote ?? "Gas is sponsored on this chain."}</p>}
    </div>
  );
}
