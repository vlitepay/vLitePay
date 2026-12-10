"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { formatUnits, parseUnits } from "viem";
import clsx from "clsx";
import { ArrowDownUp, Fuel } from "lucide-react";
import { GAS_NOT_SPONSORED_NOTE } from "@/lib/constants";
import { ADDED_NETWORKS, ARC_NETWORK } from "@/lib/networks";
import { useNetworkBalances } from "@/hooks/useNetworkBalances";
import { useSendFeeBps } from "@/hooks/useSendFeeBps";
import { useBringToArc, IRIS_WAIT_MESSAGE } from "@/hooks/useBringToArc";
import { useCctpSend } from "@/hooks/useSend";
import { ReceiptCard } from "@/components/ReceiptCard";
import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { notify } from "@/lib/notify";
import { NetworkPicker } from "./NetworkPicker";

const AMOUNT_RE = /^\d*\.?\d{0,6}$/;
const cardClass =
  "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

function toUnits(value: string): bigint | null {
  if (!AMOUNT_RE.test(value) || value === "" || value === ".") return null;
  try {
    const units = parseUnits(value, 6);
    return units > 0n ? units : null;
  } catch {
    return null;
  }
}

const fmt = (units: bigint) => Number(formatUnits(units, 6)).toLocaleString("en-US", { maximumFractionDigits: 6 });
const fmtNum = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 6 });

interface OutReceipt {
  hash: string;
  amount: string;
  toLabel: string;
}

/**
 * Move USDC between the networks the wallet already has, in either direction, always with Arc on one side. Moving from a
 * network to Arc uses the same bridge as "Send to Arc"; moving from Arc to a network uses the same cross-chain send as Send.
 * Funds always land in the person's OWN wallet on the other network (never a typed address), so there is nothing to mistype.
 */
export function MoveNetworksPanel() {
  const { address: arcAddress } = useAccount();
  const { isCircle, items, refresh } = useNetworkBalances();
  const feeBps = useSendFeeBps();
  const bridge = useBringToArc();
  const cctp = useCctpSend();

  const [fromKey, setFromKey] = useState<string>(ARC_NETWORK.key);
  const [toKey, setToKey] = useState<string>(ADDED_NETWORKS[0]?.key ?? "");
  const [amount, setAmount] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [outReceipt, setOutReceipt] = useState<OutReceipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  const from = items.find((i) => i.network.key === fromKey);
  const to = items.find((i) => i.network.key === toKey);

  function pickFrom(key: string) {
    if (key === toKey) setToKey(fromKey);
    else if (key !== ARC_NETWORK.key && toKey !== ARC_NETWORK.key) setToKey(ARC_NETWORK.key);
    setFromKey(key);
    setReviewing(false);
    setError(null);
  }
  function pickTo(key: string) {
    if (key === fromKey) setFromKey(toKey);
    else if (key !== ARC_NETWORK.key && fromKey !== ARC_NETWORK.key) setFromKey(ARC_NETWORK.key);
    setToKey(key);
    setReviewing(false);
    setError(null);
  }
  function flip() {
    setFromKey(toKey);
    setToKey(fromKey);
    setReviewing(false);
    setError(null);
  }

  // A move into Arc finished: one history entry and notification, once per burn.
  const notifiedRef = useRef<string | null>(null);
  useEffect(() => {
    const r = bridge.result;
    if (!r || notifiedRef.current === r.burnTxHash) return;
    notifiedRef.current = r.burnTxHash;
    const mintUrl = r.mintTxHash ? `${ARC_NETWORK.explorerTxUrl}${r.mintTxHash}` : undefined;
    const link = mintUrl ?? r.burnExplorerUrl;
    notify({
      category: "send",
      title: "Funds moved",
      message: `${r.amount} USDC from ${r.chainLabel} is now on Arc.`,
      href: "/transfer",
      receipt: {
        status: "success",
        title: "Moved!",
        subtitle: `USDC from ${r.chainLabel} is now on Arc.`,
        rows: [
          { label: "From", value: r.chainLabel },
          { label: "To", value: "Arc" },
          { label: "Amount", value: `${r.amount} USDC` },
          { label: "Status", value: "Confirmed" },
        ],
        explorerUrl: link,
        explorerLabel: mintUrl ? "View on Arc Explorer" : `View burn on ${r.chainLabel}`,
        shareTitle: "vLitePay transfer",
        shareText: `Moved ${r.amount} USDC from ${r.chainLabel} to Arc on vLitePay`,
        shareUrl: link,
        footerNote: r.feeNote,
      },
    });
  }, [bridge.result]);

  if (!isCircle) {
    return (
      <div className="glass-panel-flush rounded-xl p-4 text-sm text-ink-muted">
        Moving between networks comes with email or Google sign-in. With a connected wallet, you use Arc.
      </div>
    );
  }

  if (bridge.result) {
    const r = bridge.result;
    const link = r.mintTxHash ? `${ARC_NETWORK.explorerTxUrl}${r.mintTxHash}` : r.burnExplorerUrl;
    return (
      <ReceiptCard
        status="success"
        title="Moved!"
        subtitle={`USDC from ${r.chainLabel} is now on Arc.`}
        rows={[
          { label: "From", value: r.chainLabel },
          { label: "To", value: "Arc" },
          { label: "Amount", value: `${r.amount} USDC` },
          { label: "Status", value: "Confirmed" },
        ]}
        explorerUrl={link}
        explorerLabel={r.mintTxHash ? "View on Arc Explorer" : `View burn on ${r.chainLabel}`}
        shareTitle="vLitePay transfer"
        shareText={`Moved ${r.amount} USDC from ${r.chainLabel} to Arc on vLitePay`}
        shareUrl={link}
        footerNote={r.feeNote}
        onDone={() => {
          bridge.reset();
          setAmount("");
          setReviewing(false);
        }}
        doneLabel="Move more"
        celebrate
      />
    );
  }

  if (outReceipt) {
    const link = `${ARC_NETWORK.explorerTxUrl}${outReceipt.hash}`;
    return (
      <ReceiptCard
        status="success"
        title="Moved!"
        subtitle={`Arriving on ${outReceipt.toLabel} in a few minutes.`}
        rows={[
          { label: "From", value: ARC_NETWORK.label },
          { label: "To", value: outReceipt.toLabel },
          { label: "Amount", value: `${outReceipt.amount} USDC` },
          { label: "Status", value: "On its way" },
        ]}
        explorerUrl={link}
        explorerLabel="View on Arc Explorer"
        shareTitle="vLitePay transfer"
        shareText={`Moved ${outReceipt.amount} USDC from Arc to ${outReceipt.toLabel} on vLitePay`}
        shareUrl={link}
        onDone={() => {
          setOutReceipt(null);
          setAmount("");
          setReviewing(false);
        }}
        doneLabel="Move more"
        celebrate
      />
    );
  }

  if (!from || !to) return null;

  const outbound = from.network.isHome;
  const other = outbound ? to : from;
  const units = toUnits(amount);
  const fromBalance = from.usdc;
  const enough = units !== null && fromBalance !== null && units <= parseUnits(fromBalance.toFixed(6), 6);
  const walletReady = outbound ? !!other.address : !!other.address && !!other.walletId;
  const valid = !!arcAddress && units !== null && enough && walletReady && from.network.key !== to.network.key;

  const fee = units !== null ? (units * BigInt(feeBps)) / 10_000n : null;
  const net = units !== null && fee !== null ? units - fee : null;
  // Display only: Circle's provider fee is "up to 0.10%", shown at that cap, on moves into Arc.
  const providerFee = units !== null ? units / 1000n : null;
  const receiveInbound = units !== null && fee !== null && providerFee !== null ? units - fee - providerFee : null;
  const receives = outbound ? net : receiveInbound;
  const working = cctp.busy || bridge.busy;
  const sourceGasWarning = !outbound && !from.network.gasSponsored;
  const waitMessage = !outbound && bridge.error === IRIS_WAIT_MESSAGE;
  const shownError = outbound ? cctp.error : waitMessage ? null : bridge.error;

  async function confirm() {
    setError(null);
    if (!valid || units === null || fee === null || net === null || !from || !to) return;
    if (outbound) {
      const result = await cctp.sendCrossChain(net, to.network.cctpDomain, other.address as `0x${string}`, fee);
      if (result) {
        const sent = fmt(net);
        const link = `${ARC_NETWORK.explorerTxUrl}${result.hash}`;
        setOutReceipt({ hash: result.hash, amount: sent, toLabel: to.network.label });
        notify({
          category: "send",
          title: "Funds moved",
          message: `${sent} USDC from Arc is on its way to ${to.network.label}.`,
          href: "/transfer",
          receipt: {
            status: "success",
            title: "Moved!",
            subtitle: `Arriving on ${to.network.label} in a few minutes.`,
            rows: [
              { label: "From", value: ARC_NETWORK.label },
              { label: "To", value: to.network.label },
              { label: "Amount", value: `${sent} USDC` },
              { label: "Status", value: "On its way" },
            ],
            explorerUrl: link,
            explorerLabel: "View on Arc Explorer",
            shareTitle: "vLitePay transfer",
            shareText: `Moved ${sent} USDC from Arc to ${to.network.label} on vLitePay`,
            shareUrl: link,
          },
        });
        setReviewing(false);
        refresh();
      }
    } else if (from.walletId && from.address) {
      const done = await bridge.bridge({
        chainKey: from.network.key,
        walletId: from.walletId,
        walletAddress: from.address as `0x${string}`,
        amountUnits: units,
        feeBps,
      });
      if (done) {
        setReviewing(false);
        refresh();
      }
    }
  }

  const balanceText = (b: typeof from) => (b.usdc === null ? "No balance info" : `${fmtNum(b.usdc)} USDC`);

  if (reviewing && valid && units !== null && receives !== null) {
    const rows = [
      { label: "From", value: from.network.label },
      { label: "To", value: to.network.label },
      { label: `Fee (${(feeBps / 100).toFixed(2)}%)`, value: `${outbound ? "" : "≈ "}${fmt(fee ?? 0n)} USDC` },
      ...(outbound ? [] : [{ label: "Provider fee (up to 0.10%)", value: `≈ ${fmt(providerFee ?? 0n)} USDC` }]),
      { label: `You receive on ${to.network.shortName}`, value: `${outbound ? "" : "≈ "}${fmt(receives > 0n ? receives : 0n)} USDC` },
    ];
    return (
      <div className="space-y-4">
        <p className="px-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">Step 2 of 2 · Review</p>
        <div className={clsx(cardClass, "space-y-1 py-6 text-center")}>
          <p className="text-xs text-ink-muted">You&apos;re moving</p>
          <p className="stat-mono text-4xl font-bold tracking-[-0.03em]">{fmt(units)} USDC</p>
        </div>
        <div className={clsx(cardClass, "space-y-2 text-sm")}>
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-4">
              <span className="text-ink-muted">{r.label}</span>
              <span className="stat-mono break-all text-right font-medium">{r.value}</span>
            </div>
          ))}
        </div>
        <ErrorNotice message={shownError} />
        <div className="grid grid-cols-3 gap-3">
          <button type="button" onClick={() => setReviewing(false)} disabled={working} className="btn-vlite-secondary min-h-[48px] disabled:opacity-50">
            Back
          </button>
          <button type="button" onClick={confirm} disabled={working} className="btn-vlite-primary col-span-2 min-h-[48px]">
            {working ? "Confirming move…" : "Confirm and move"}
          </button>
        </div>
        {sourceGasWarning && <p className="text-center text-[11px] text-warning">{GAS_NOT_SPONSORED_NOTE}</p>}
      </div>
    );
  }

  const pickerOptions = items;
  return (
    <div className="space-y-4">
      {!outbound && bridge.pending && !bridge.busy && (
        <div className="glass-panel-flush space-y-2 rounded-xl p-3 text-xs">
          <p>A move from this network is still arriving on Arc.</p>
          <div className="flex gap-3">
            <button type="button" onClick={() => bridge.resume()} className="font-semibold text-vlite-purple underline dark:text-vlite-cyan">
              Resume
            </button>
            <button type="button" onClick={bridge.dismissPending} className="text-ink-muted underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="relative space-y-2">
        <NetworkPicker label="From" value={from} options={pickerOptions} onChange={pickFrom} balanceText={balanceText(from)} disabled={working} />
        <div className="flex justify-center">
          <button
            type="button"
            onClick={flip}
            disabled={working}
            aria-label="Swap direction"
            className="-my-3 z-10 flex h-10 w-10 items-center justify-center rounded-full glass-panel-flush text-ink-muted transition-colors hover:text-vlite-purple"
          >
            <ArrowDownUp size={17} />
          </button>
        </div>
        <NetworkPicker label="To" value={to} options={pickerOptions} onChange={pickTo} balanceText={balanceText(to)} disabled={working} />
      </div>

      <div className={cardClass}>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="move-amount" className="text-xs text-ink-muted">
            Amount (USDC)
          </label>
          <button
            type="button"
            onClick={() => fromBalance !== null && setAmount(String(Math.floor(fromBalance * 1e6) / 1e6))}
            className="text-xs font-semibold text-vlite-purple hover:underline dark:text-vlite-cyan"
          >
            Max
          </button>
        </div>
        <input
          id="move-amount"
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
          Balance: {fromBalance === null ? "-" : fmtNum(fromBalance)} USDC on {from.network.label}
        </p>
      </div>

      {!walletReady && <p className="text-sm text-danger">You don&apos;t have a wallet on {other.network.label} yet.</p>}
      {units !== null && !enough && fromBalance !== null && <p className="text-sm text-danger">Not enough USDC on {from.network.label}.</p>}

      {units !== null && receives !== null && (
        <div className={clsx(cardClass, "space-y-1.5 text-sm")}>
          <div className="flex justify-between">
            <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
            <span className="stat-mono">
              {outbound ? "" : "≈ "}
              {fmt(fee ?? 0n)} USDC
            </span>
          </div>
          <div className="flex justify-between font-semibold">
            <span>You receive on {to.network.shortName}</span>
            <span className="stat-mono">
              {outbound ? "" : "≈ "}
              {fmt(receives > 0n ? receives : 0n)} USDC
            </span>
          </div>
        </div>
      )}

      <ErrorNotice message={error} />
      <button
        type="button"
        onClick={() => {
          setError(null);
          setReviewing(true);
        }}
        disabled={!valid || working}
        className="btn-vlite-primary w-full min-h-[52px]"
      >
        Review
      </button>

      <p className={clsx("flex items-center justify-center gap-1.5 text-[11px]", sourceGasWarning ? "text-warning" : "text-ink-muted")}>
        <Fuel size={11} aria-hidden />
        {sourceGasWarning ? GAS_NOT_SPONSORED_NOTE : outbound ? "Arc uses USDC for gas." : "Gas is free on this network."}
      </p>
    </div>
  );
}
