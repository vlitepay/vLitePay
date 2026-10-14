"use client";

import { useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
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

const inputClass =
  "w-full rounded-xl px-3 py-2 bg-white/60 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan";

// Same card surface as the Arc tab's cards (Bank account / amount): fill, border, blur and radius — no solid white fill.
const rowCardClass =
  "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl";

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
 * The Bank sheet's "USDC on other chains": the selected chain's header (logo, name, short address, USDC balance) with
 * a chevron, and that chain's action panel open under it (Withdraw to bank / Send external). The chevron reveals the
 * other three chains (Base / Arbitrum / Ethereum Sepolia and Avalanche Fuji); picking one swaps the header and panel
 * and folds the list back up. Each chain is at its own Circle wallet address (NOT the Arc address). Gas is only ever a
 * warning. No CCTP.
 */
export function BankChainsSection({ bankFeeBps }: { bankFeeBps?: number }) {
  const { isCircle, wallets, balances, loading, refresh } = useChainUsdcBalances();
  const sendFeeBps = useSendFeeBps();
  // The first chain is selected by default, so its action panel is open straight away.
  const [selectedKey, setSelectedKey] = useState<string>(CIRCLE_WALLET_CHAINS[0].key);
  const [expanded, setExpanded] = useState(false);

  // Only Circle sessions have these wallets.
  if (!isCircle) return null;

  const selected = CIRCLE_WALLET_CHAINS.find((c) => c.key === selectedKey) ?? CIRCLE_WALLET_CHAINS[0];
  const others = CIRCLE_WALLET_CHAINS.filter((c) => c.key !== selected.key);

  function chainSummary(chain: Chain) {
    const row = balances.find((b) => b.circleBlockchain === chain.circleBlockchain);
    const wallet = wallets[chain.circleBlockchain];
    const balance = row?.balance ?? null;
    return (
      <>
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
      </>
    );
  }

  return (
    <div className="space-y-3">
      <div className="px-1">
        <h3 className="text-sm font-semibold">USDC on other chains</h3>
        <p className="text-xs text-ink-muted">Each chain has its own wallet address.</p>
      </div>

      {/* Selected chain header — always visible; the chevron opens the switcher. */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-label="Switch chain"
        className={clsx(rowCardClass, "w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left ring-2 ring-vlite-cyan")}
      >
        {chainSummary(selected)}
        <ChevronDown size={18} className={clsx("shrink-0 text-ink-muted transition-transform", expanded && "rotate-180")} />
      </button>

      {expanded && (
        <div className="space-y-2">
          {others.map((chain) => (
            <button
              key={chain.key}
              type="button"
              onClick={() => {
                setSelectedKey(chain.key);
                setExpanded(false);
              }}
              className={clsx(rowCardClass, "w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-colors")}
            >
              {chainSummary(chain)}
            </button>
          ))}
        </div>
      )}

      <ChainPanel
        key={selected.key}
        chain={selected}
        walletId={wallets[selected.circleBlockchain]?.id ?? null}
        address={wallets[selected.circleBlockchain]?.address ?? null}
        balance={balances.find((b) => b.circleBlockchain === selected.circleBlockchain)?.balance ?? null}
        bankFeeBps={bankFeeBps}
        sendFeeBps={sendFeeBps}
        onSent={refresh}
      />
    </div>
  );
}

function ChainPanel({
  chain,
  walletId,
  address,
  balance,
  bankFeeBps,
  sendFeeBps,
  onSent,
}: {
  chain: Chain;
  walletId: string | null;
  address: string | null;
  balance: string | null;
  bankFeeBps?: number;
  sendFeeBps: number;
  onSent: () => void;
}) {
  const [tab, setTab] = useState<"bank" | "send">("bank");
  const [bankAmount, setBankAmount] = useState("");
  const [to, setTo] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ amount: string; hash: string; feeNote?: string } | null>(null);

  const gasNote = gasNoteFor(chain.circleBlockchain);

  // Withdraw to bank — preview only.
  const bankUnits = toUnits(bankAmount);
  const bankFee = bankUnits !== null && bankFeeBps !== undefined ? (bankUnits * BigInt(bankFeeBps)) / 10_000n : null;

  // Send external — same fee as Arc Send: fee = amount * feeBps / 10000, recipient gets amount - fee.
  const sendUnits = toUnits(sendAmount);
  const sendFee = sendUnits !== null ? (sendUnits * BigInt(sendFeeBps)) / 10_000n : null;
  const sendNet = sendUnits !== null && sendFee !== null ? sendUnits - sendFee : null;

  async function handleSend() {
    setError(null);
    setReceipt(null);
    if (!walletId || !address) return setError("No wallet on this chain yet.");
    if (!isAddress(to)) return setError("Enter a valid address.");
    if (to.toLowerCase() === address.toLowerCase()) return setError("That is this wallet's own address.");
    if (sendUnits === null || sendFee === null || sendNet === null) return setError("Enter an amount.");
    if (balance !== null && sendUnits > parseUnits(balance, 6)) return setError("Not enough USDC on this chain.");
    if (sendFee > 0n && !(TREASURY_ADDRESS && isAddress(TREASURY_ADDRESS))) {
      return setError("The fee address isn't configured, so nothing was sent.");
    }

    setBusy(true);
    try {
      // 1) the recipient's amount, 2) the fee to the treasury (two confirmations; the fee goes second so a failed fee never strands the send).
      const hash = await sendUsdcFromChainWallet({ walletId, usdc: chain.usdc, to: to as `0x${string}`, amountUnits: sendNet });
      let feeNote: string | undefined;
      if (sendFee > 0n) {
        try {
          await sendUsdcFromChainWallet({
            walletId,
            usdc: chain.usdc,
            to: TREASURY_ADDRESS as `0x${string}`,
            amountUnits: sendFee,
          });
        } catch (feeErr) {
          feeNote = `The fee transfer didn't complete: ${describeChainSendError(feeErr)}`;
        }
      }
      setReceipt({ amount: fmt(sendNet), hash, feeNote });
      setTo("");
      setSendAmount("");
      onSent();
    } catch (err) {
      setError(describeChainSendError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="glass-panel-flush rounded-2xl p-3.5 space-y-3">
      <div className="glass-panel-flush rounded-xl p-1 flex">
        {(
          [
            ["bank", "Withdraw to bank"],
            ["send", "Send external"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setError(null);
            }}
            className={clsx(
              "flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors",
              tab === key ? "bg-vlite-navy-light text-white" : "text-ink-muted"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "bank" ? (
        <div className="space-y-1.5">
          <input
            value={bankAmount}
            onChange={(e) => setBankAmount(e.target.value)}
            inputMode="decimal"
            placeholder="Amount (USDC)"
            className={clsx(inputClass, "stat-mono")}
          />
          {bankUnits !== null && bankFee !== null && (
            <div className="text-xs text-ink-muted stat-mono space-y-0.5">
              <div className="flex justify-between">
                <span>Amount</span>
                <span>{fmt(bankUnits)} USDC</span>
              </div>
              <div className="flex justify-between">
                <span>Fee ({((bankFeeBps ?? 0) / 100).toFixed(2)}%)</span>
                <span>{fmt(bankFee)} USDC</span>
              </div>
              <div className="flex justify-between font-semibold text-ink-light dark:text-ink-dark">
                <span>Total</span>
                <span>{fmt(bankUnits + bankFee)} USDC</span>
              </div>
            </div>
          )}
          <button disabled className="btn-vlite-primary w-full !py-2 text-sm">
            Withdraw to bank
          </button>
          <p className="text-[11px] text-ink-muted">Bank cash-out is not live yet.</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <input
            value={to}
            onChange={(e) => setTo(e.target.value.trim())}
            placeholder="Address (0x…)"
            autoComplete="off"
            className={clsx(inputClass, "stat-mono")}
          />
          <input
            value={sendAmount}
            onChange={(e) => setSendAmount(e.target.value)}
            inputMode="decimal"
            placeholder="Amount (USDC)"
            className={clsx(inputClass, "stat-mono")}
          />
          {sendUnits !== null && sendFee !== null && sendNet !== null && (
            <div className="text-xs text-ink-muted stat-mono space-y-0.5">
              <div className="flex justify-between">
                <span>Fee ({(sendFeeBps / 100).toFixed(2)}%)</span>
                <span>{fmt(sendFee)} USDC</span>
              </div>
              <div className="flex justify-between font-semibold text-ink-light dark:text-ink-dark">
                <span>Recipient receives</span>
                <span>{fmt(sendNet)} USDC</span>
              </div>
            </div>
          )}
          <button onClick={handleSend} disabled={busy || !walletId} className="btn-vlite-primary w-full !py-2 text-sm">
            {busy ? "Confirming…" : "Send"}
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
      <p className={clsx("text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>
        {gasNote ?? "Gas is sponsored on this chain."}
      </p>
    </div>
  );
}
