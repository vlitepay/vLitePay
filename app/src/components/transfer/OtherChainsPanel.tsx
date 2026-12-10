"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import clsx from "clsx";
import { Check, ChevronDown } from "lucide-react";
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
import { IRIS_WAIT_MESSAGE, useBringToArc } from "@/hooks/useBringToArc";
import { notify } from "@/lib/notify";

// Treasury for the send fee on these chains: configuration, never a hardcoded address. Referenced literally so Next inlines it.
const TREASURY_ADDRESS = process.env.NEXT_PUBLIC_TREASURY_ADDRESS;

// The chain logos the app already ships in /public/chains (same files ChainSelector uses).
const CHAIN_LOGO_SRC: Record<string, string> = {
  base_sepolia: "/chains/base.png",
  arbitrum_sepolia: "/chains/arbitrum.svg",
  ethereum_sepolia: "/chains/ethereum.svg",
  avalanche_fuji: "/chains/avalanche.svg",
  arc: "/chains/arc.svg",
};

// Same card treatment as the Arc Send tab (SendPanel) so both tabs read as one screen.
const cardClass =
  "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

/** Chain order on the picker; Base is the default whenever "Other chains" is opened. */
const CHAIN_ORDER = ["base_sepolia", "arbitrum_sepolia", "ethereum_sepolia", "avalanche_fuji"] as const;
const DEFAULT_CHAIN_KEY = "base_sepolia";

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
  // anything configured but not in the list above still appears, after it
  ...CIRCLE_WALLET_CHAINS.filter((c) => !(CHAIN_ORDER as readonly string[]).includes(c.key)),
];

/**
 * Send tab → "Other chains", laid out like the Arc tab: Send to (Username | Address, QR, recents — the same RecipientInput, so
 * usernames resolve through the Arc registry exactly as on Arc) → Token (USDC only) + chain + Amount → Fee / Recipient receives
 * → Send. Each chain is the user's own Circle wallet on that chain (NOT the Arc address). Same fee as Arc Send; gas is only
 * ever a warning. A username resolves to its registry address, which becomes the destination on the selected chain.
 */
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
  // "Send" (to anyone, on the selected chain) or "Bring to Arc" (inbound CCTP: this chain → your own Arc wallet).
  const [mode, setMode] = useState<"send" | "bring">("send");
  // Step 2 of the send: a read-only summary the person confirms before anything is signed.
  const [reviewing, setReviewing] = useState(false);
  const bridgeApi = useBringToArc();

  // Send to Arc succeeded → one history entry + notification, the same call and shape normal Arc Send uses (notify: Home → Recent,
  // the bell, and a push if allowed). The receipt stored is exactly the one the green card below shows. Once per burn tx.
  const notifiedBringRef = useRef<string | null>(null);
  useEffect(() => {
    const r = bridgeApi.result;
    if (!r || notifiedBringRef.current === r.burnTxHash) return;
    notifiedBringRef.current = r.burnTxHash;
    const mintUrl = r.mintTxHash ? `https://testnet.arcscan.app/tx/${r.mintTxHash}` : undefined;
    const link = mintUrl ?? r.burnExplorerUrl;
    notify({
      category: "send",
      title: "Transfer sent",
      message: `${r.amount} USDC from ${r.chainLabel} is now on Arc.`,
      href: "/transfer",
      receipt: {
        status: "success",
        title: "Sent!",
        subtitle: `USDC from ${r.chainLabel} is now on Arc.`,
        rows: [
          { label: "From", value: r.chainLabel },
          { label: "To", value: arcAddress ? `Arc · ${arcAddress.slice(0, 6)}…${arcAddress.slice(-4)}` : "Arc" },
          { label: "Amount", value: `${r.amount} USDC` },
          { label: "Status", value: "Confirmed" },
        ],
        explorerUrl: link,
        explorerLabel: mintUrl ? "View on Arc Explorer" : `View burn on ${r.chainLabel}`,
        shareTitle: "vLitePay transfer",
        shareText: `Sent ${r.amount} USDC from ${r.chainLabel} to Arc on vLitePay`,
        shareUrl: link,
        footerNote: r.feeNote,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridgeApi.result]);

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

  // Success: the same ReceiptCard Arc Send shows (amount, USDC, who it went to, destination chain, explorer, Share) — no fee line.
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

  // Inbound success: the same ReceiptCard family as Send's "Sent!" — no fee line.
  if (bridgeApi.result) {
    const r = bridgeApi.result;
    const mintUrl = r.mintTxHash ? `https://testnet.arcscan.app/tx/${r.mintTxHash}` : undefined;
    const link = mintUrl ?? r.burnExplorerUrl;
    return (
      <ReceiptCard
        status="success"
        title="Sent!"
        subtitle={`USDC from ${r.chainLabel} is now on Arc.`}
        rows={[
          { label: "From", value: r.chainLabel },
          { label: "To", value: arcAddress ? `Arc · ${arcAddress.slice(0, 6)}…${arcAddress.slice(-4)}` : "Arc" },
          { label: "Amount", value: `${r.amount} USDC` },
          { label: "Status", value: "Confirmed" },
        ]}
        explorerUrl={link}
        explorerLabel={mintUrl ? "View on Arc Explorer" : `View burn on ${r.chainLabel}`}
        shareTitle="vLitePay transfer"
        shareText={`Sent ${r.amount} USDC from ${r.chainLabel} to Arc on vLitePay`}
        footerNote={r.feeNote}
        shareUrl={link}
        onDone={() => {
          bridgeApi.reset();
          setAmount("");
          setReviewing(false);
        }}
        doneLabel="Send another"
      />
    );
  }

  // Always a real chain (Base by default) — the full send card is never replaced by an empty "Select a chain".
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

  // Same fee as Arc Send: fee = amount * feeBps / 10000, recipient gets amount - fee.
  const units = toUnits(amount);
  const fee = units !== null ? (units * BigInt(sendFeeBps)) / 10_000n : null;
  const net = units !== null && fee !== null ? units - fee : null;

  // Blocked for the sender's own address on Arc (what a username resolves to) and on the selected chain.
  const isSelfSend =
    !!resolvedAddress &&
    ((!!arcAddress && resolvedAddress.toLowerCase() === arcAddress.toLowerCase()) ||
      (!!chainAddress && resolvedAddress.toLowerCase() === chainAddress.toLowerCase()));
  const enoughBalance = balance === null || units === null || units <= parseUnits(balance, 6);
  const valid = !!resolvedAddress && units !== null && enoughBalance && !isSelfSend && !!walletId;

  const gasNote = gasNoteFor(selected.circleBlockchain);

  // Inbound ("Bring to Arc"): needs an amount, enough USDC on this chain, and this chain's Circle wallet — no recipient (it's you).
  const bringValid = units !== null && units > 0n && enoughBalance && !!walletId && !!chainAddress && !!arcAddress;
  // Preview only: the amount that arrives is ≈ the amount sent (Circle's network fee is tiny); the platform fee is a separate transfer
  // on Arc AFTER the mint, ≈ rate × what arrives — it is never deducted before the burn.
  const bringFee = units !== null && units > 0n ? (units * BigInt(sendFeeBps)) / 10_000n : null;
  // Display only: Circle's provider fee is "up to 0.10%", shown at that cap. "You receive on Arc" is what is left after BOTH fees.
  const bringProviderFee = units !== null && units > 0n ? units / 1000n : null;
  const bringNet = units !== null && units > 0n ? units - (bringFee ?? 0n) - (bringProviderFee ?? 0n) : null;

  async function handleBring() {
    setError(null);
    if (!walletId || !chainAddress) return setError("No wallet on this chain yet.");
    if (units === null || units <= 0n) return setError("Enter an amount.");
    if (balance !== null && units > parseUnits(balance, 6)) return setError("Not enough USDC on this chain.");
    const done = await bridgeApi.bridge({
      chainKey: selected.key,
      walletId,
      walletAddress: chainAddress as `0x${string}`,
      amountUnits: units,
      feeBps: sendFeeBps,
    });
    if (done) {
      setReviewing(false);
      refresh();
    }
  }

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
      // 1) the recipient's amount, 2) the fee to the treasury (two confirmations; the fee goes second so a failed fee never strands the send).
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
      // Same call Arc Send and Send to Arc use: Home → Recent, the notification bell (unread) and a native push if the person has
      // allowed it. The stored receipt is exactly the one the green card shows.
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

  const bring = mode === "bring";
  const working = busy || bridgeApi.busy;
  const waitMessageShown = bring && bridgeApi.error === IRIS_WAIT_MESSAGE;

  // Step 2: review. Nothing here signs anything; "Confirm and send" runs the same handlers as before.
  if (reviewing && (bring ? bringValid : valid) && units !== null) {
    const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
    const recipientLabel = resolvedAddress
      ? recipientInput.trim() && !recipientInput.trim().toLowerCase().startsWith("0x")
        ? recipientInput.trim()
        : shortAddr(resolvedAddress)
      : "";
    const reviewRows = bring
      ? [
          { label: "From", value: selected.label },
          { label: "To", value: arcAddress ? `Arc · ${shortAddr(arcAddress)}` : "Arc" },
          { label: `Fee (${(sendFeeBps / 100).toFixed(2)}%)`, value: `≈ ${fmt(bringFee ?? 0n)} USDC` },
          { label: "Provider fee (up to 0.10%)", value: `≈ ${fmt(bringProviderFee ?? 0n)} USDC` },
          { label: "You receive on Arc", value: `≈ ${fmt(bringNet !== null && bringNet > 0n ? bringNet : 0n)} USDC` },
        ]
      : [
          { label: "To", value: recipientLabel },
          { label: "Network", value: selected.label },
          { label: `Fee (${(sendFeeBps / 100).toFixed(2)}%)`, value: `${fmt(fee ?? 0n)} USDC` },
          { label: "Recipient receives", value: `${fmt(net !== null && net > 0n ? net : 0n)} USDC` },
        ];
    return (
      <div className="space-y-4">
        <div className={clsx(cardClass, "text-center space-y-1")}>
          <p className="text-xs text-ink-muted">{bring ? "You're bringing to Arc" : "You're sending"}</p>
          <p className="stat-mono text-4xl font-bold tracking-[-0.03em]">{fmt(units)} USDC</p>
        </div>
        <div className={clsx(cardClass, "space-y-2 text-sm")}>
          {reviewRows.map((r) => (
            <div key={r.label} className="flex justify-between gap-4">
              <span className="text-ink-muted">{r.label}</span>
              <span className="stat-mono text-right break-all font-medium">{r.value}</span>
            </div>
          ))}
        </div>
        <ErrorNotice message={waitMessageShown ? null : bring ? bridgeApi.error : error} />
        <div className="grid grid-cols-3 gap-3">
          <button type="button" onClick={() => setReviewing(false)} disabled={working} className="btn-vlite-secondary min-h-[48px] disabled:opacity-50">
            Back
          </button>
          <button
            type="button"
            onClick={bring ? handleBring : handleSend}
            disabled={working}
            className="btn-vlite-primary col-span-2 min-h-[48px]"
          >
            {working ? "Confirming send…" : "Confirm and send"}
          </button>
        </div>
        <p className={clsx("text-center text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>{gasNote ?? "Gas is sponsored on this chain."}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Send to anyone on this chain, or bring your own USDC from this chain to Arc */}
      <div className="flex justify-end">
        <div className="glass-panel-flush rounded-full p-1 flex gap-1 text-xs font-semibold">
          {(["send", "bring"] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={working}
              onClick={() => {
                setMode(m);
                setError(null);
                setReviewing(false);
              }}
              className={clsx(
                "px-3 py-1.5 rounded-full transition",
                mode === m ? "bg-vlite-navy-light text-white" : "text-ink-muted hover:text-ink-light dark:hover:text-ink-dark"
              )}
            >
              {m === "send" ? "Send" : "Send to Arc"}
            </button>
          ))}
        </div>
      </div>

      {/* A bridge that already burned on the source chain but hasn't minted yet (app closed, or Iris was slow) — resume, never re-burn. */}
      {bring && bridgeApi.pending && !bridgeApi.busy && (
        <div className="glass-panel-flush rounded-xl p-3 text-xs space-y-2">
          <p className="text-ink-muted">
            A bridge of {(Number(bridgeApi.pending.amountUnits) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 })} USDC is waiting to arrive on Arc.
          </p>
          <div className="flex gap-3">
            <button type="button" onClick={() => bridgeApi.resume()} className="font-semibold text-vlite-purple dark:text-vlite-cyan underline">
              Resume
            </button>
            <button type="button" onClick={bridgeApi.dismissPending} className="text-ink-muted underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {/* Card 1 — Send: Send to (same RecipientInput as Arc: Username | Address, QR, recents). Bring: destination = your Arc wallet. */}
        {bring ? (
          <div className={clsx(cardClass, "z-30 flex items-center justify-between gap-3")}>
            <span className="text-xs text-ink-muted">To</span>
            <span className="flex items-center gap-2 text-sm font-medium min-w-0">
              <ChainLogo chainKey="arc" size={22} />
              <span className="truncate">Arc</span>
              <span className="stat-mono text-xs text-ink-muted shrink-0">
                {arcAddress ? `${arcAddress.slice(0, 6)}…${arcAddress.slice(-4)}` : ""}
              </span>
            </span>
          </div>
        ) : (
          <div className={clsx(cardClass, "z-30")}>
            <RecipientInput value={recipientInput} onChange={setRecipientInput} onResolvedAddress={setResolvedAddress} />
          </div>
        )}

        {/* Card 2 — Token (USDC only), chain, amount */}
        <div className={clsx(cardClass, "z-20 space-y-4")}>
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs text-ink-muted">Token</label>
            {/* Locked to USDC — no picker on this tab. */}
            <div className="glass-panel-flush rounded-2xl pl-2.5 pr-3 py-1.5 flex items-center gap-2">
              <TokenIcon symbol="USDC" size={24} />
              <span className="font-semibold text-sm">USDC</span>
            </div>
          </div>

          <div>
            <label className="text-xs text-ink-muted mb-1.5 block">{bring ? "From chain" : "Chain"}</label>
            <div ref={triggerWrapRef} className="relative">
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="w-full glass-panel-flush rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-white/10 transition"
              >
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
              </button>

              {open &&
                menuRect &&
                createPortal(
                  <AnimatePresence>
                    {/* z-[90]/z-[100]: above the Transfer bottom sheets (root z-[80]) — at z-40/z-50 the list opened UNDER the sheet. */}
                    <div key="other-chains-backdrop" className="fixed inset-0 z-[90]" onClick={() => setOpen(false)} />
                    <motion.div
                      key="other-chains-menu"
                      initial={{ opacity: 0, y: -6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.98 }}
                      transition={{ duration: 0.15 }}
                      style={{ position: "fixed", top: menuRect.top, left: menuRect.left, width: menuRect.width }}
                      className="menu-panel z-[100] overflow-hidden py-1"
                    >
                      {ORDERED_CHAINS.map((chain) => (
                        <button
                          key={chain.key}
                          type="button"
                          onClick={() => {
                            setSelectedKey(chain.key);
                            setError(null);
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
                            {chain.key === selected.key && <Check size={15} className="text-vlite-purple shrink-0" />}
                          </span>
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
                onClick={() => setAmount(balance ?? "")}
                className="text-xs font-semibold text-vlite-purple dark:text-vlite-cyan hover:underline"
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
              className="w-full stat-mono text-3xl font-bold bg-transparent outline-none border-b-2 border-white/20 dark:border-white/10 focus:border-vlite-cyan pb-2"
            />
            <p className="text-xs text-ink-muted mt-1.5 stat-mono">
              Balance: {balanceFor(selected)} USDC on {selected.label}
            </p>
          </div>
        </div>

        {/* Card 3 — Receipt (only once there is an amount; no zero fee rows before that) */}
        {units !== null && units > 0n && (bring ? (
          <div className={clsx(cardClass, "z-10 text-sm space-y-1.5")}>
            <div className="flex justify-between">
              <span className="text-ink-muted">Fee ({(sendFeeBps / 100).toFixed(2)}%)</span>
              <span className="stat-mono">≈ {fmt(bringFee ?? 0n)} USDC</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-muted">Provider · up to 0.10%</span>
              <span className="stat-mono">≈ {fmt(bringProviderFee ?? 0n)} USDC</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>You receive on Arc</span>
              <span className="stat-mono">≈ {fmt(bringNet !== null && bringNet > 0n ? bringNet : 0n)} USDC</span>
            </div>
          </div>
        ) : (
          <div className={clsx(cardClass, "z-10 text-sm space-y-1.5")}>
            <div className="flex justify-between">
              <span className="text-ink-muted">Fee ({(sendFeeBps / 100).toFixed(2)}%)</span>
              <span className="stat-mono">{fmt(fee ?? 0n)} USDC</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Recipient receives</span>
              <span className="stat-mono">{fmt(net !== null && net > 0n ? net : 0n)} USDC</span>
            </div>
          </div>
        ))}
      </div>

      {/* Errors go to the top banner. The one exception is the soft "still confirming" wait message, which keeps its inline Retry. */}
      <ErrorNotice message={waitMessageShown ? null : bring ? bridgeApi.error : error} />
      {waitMessageShown && (
        <p className="text-sm text-danger">
          {bridgeApi.error}{" "}
          <button type="button" onClick={() => bridgeApi.resume()} className="underline font-semibold">
            Retry
          </button>
        </p>
      )}
      {!bring && isSelfSend && <p className="text-sm text-danger">You can&apos;t send to yourself.</p>}
      <ErrorNotice message={bring && !bridgeApi.error ? error : null} />

      {bring ? (
        <button
          onClick={() => {
            setError(null);
            setReviewing(true);
          }}
          disabled={!bringValid || working}
          className="btn-vlite-primary w-full"
        >
          Review
        </button>
      ) : (
        <button
          onClick={() => {
            setError(null);
            setReviewing(true);
          }}
          disabled={!valid || busy}
          className="btn-vlite-primary w-full"
        >
          Review
        </button>
      )}

      {/* Warning only — never disables a button. */}
      <p className={clsx("text-[11px]", gasNote ? "text-warning" : "text-ink-muted")}>{gasNote ?? "Gas is sponsored on this chain."}</p>
    </div>
  );
}
