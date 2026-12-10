"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { parseUnits } from "viem";
import clsx from "clsx";
import { TOKENS, TokenSymbol, CCTP_CHAINS } from "@/lib/constants";
import { ChevronDown } from "lucide-react";
import { TokenIcon } from "@/components/TokenIcon";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useDisplayCurrency } from "@/hooks/useDisplayCurrency";
import { useLocalSend, useCctpSend } from "@/hooks/useSend";
import { RecipientInput } from "./RecipientInput";
import { ChainSelector } from "./ChainSelector";
import { formatTokenAmount } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { useVLiteStore } from "@/store/useVLiteStore";
import { useRecentHistoryStore } from "@/store/useRecentHistoryStore";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { ReceiptCard } from "@/components/ReceiptCard";
import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { fetchCctpMessageStatus, destinationExplorerTxUrl, CCTP_DOMAIN } from "@/lib/cctp";

// Reuses the P2P protocol fee reader's shape — sendFeeBps is a sibling config
// value on the same contract, so we read it directly here for simplicity.
import { useAccount, useReadContract } from "wagmi";
import { CONTRACTS } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";

function useSendFee() {
  const { data } = useReadContract({
    address: CONTRACTS.p2pEscrow,
    abi: p2pEscrowAbi,
    functionName: "sendFeeBps",
    query: { enabled: !!CONTRACTS.p2pEscrow },
  });
  return { feeBps: data ? Number(data) : 25 };
}

export function SendPanel() {
  const { address } = useAccount();
  const { balances } = useTokenBalances();
  const { rates } = useExchangeRates();
  const { feeBps } = useSendFee();
  // Value hints use the person's own currency (NGN, KES and so on), USD when no live rate exists.
  const { format: formatLocal } = useDisplayCurrency();

  const [recipientInput, setRecipientInput] = useState("");
  const [resolvedAddress, setResolvedAddress] = useState<`0x${string}` | null>(null);

  // Pre-fill from the header search overlay's "Send" action
  // (/transfer?tab=send&to=username) — same recipient field, same
  // RecipientInput/resolve flow below, not a new send flow. Only applies
  // once on mount so a user clearing the field afterward isn't fought.
  const searchParams = useSearchParams();
  useEffect(() => {
    const to = searchParams.get("to");
    if (to) setRecipientInput(to.toLowerCase().replace(/[^a-z0-9_]/g, ""));
    // A "Send again" contact (Home) or a pay link hands its recipient (and, for a pay link, amount + token) over once, then clears it.
    const { recipient, amount: prefillAmount, token: prefillToken, clear } = useSendPrefillStore.getState();
    if (recipient) {
      setRecipientInput(recipient.toLowerCase().replace(/[^a-z0-9_]/g, ""));
      if (prefillToken) setToken(prefillToken);
      if (prefillAmount) setAmount(prefillAmount);
      clear();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [token, setToken] = useState<TokenSymbol>("USDC");
  // Token picker (the pill on the Token row) — display only; selecting calls the same setToken/setChain as the old tiles did.
  const [tokenMenuOpen, setTokenMenuOpen] = useState(false);
  const tokenPickerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!tokenMenuOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (!tokenPickerRef.current?.contains(e.target as Node)) setTokenMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [tokenMenuOpen]);
  const [chain, setChain] = useState<string>("arc");
  const [amount, setAmount] = useState("");
  // Two steps: fill in the form, then review before anything is signed.
  const [reviewing, setReviewing] = useState(false);
  const [receipt, setReceipt] = useState<{
    kind: "local" | "cctp";
    hash: `0x${string}`;
    token: TokenSymbol;
    netAmount: number;
    recipientLabel: string;
    chainLabel?: string;
    destinationDomain?: number;
    usedForwarding?: boolean;
    irisEmpty?: boolean;
  } | null>(null);
  const [mintInfo, setMintInfo] = useState<{ status: "minting" | "minted" | "iris_empty"; destTxHash?: string } | null>(null);

  const { send, busy: localBusy, error: localError } = useLocalSend();
  const { sendCrossChain, busy: cctpBusy, error: cctpError } = useCctpSend();
  const markFirstActionComplete = useVLiteStore((s) => s.markFirstActionComplete);
  const busy = localBusy || cctpBusy;
  const error = localError || cctpError;

  const decimals = TOKENS[token].decimals;
  const numericAmount = Number(amount) || 0;
  const usdValue = numericAmount * rates.crypto[token];
  const fee = numericAmount * (feeBps / 10_000);
  const netAmount = numericAmount - fee;
  const balance = balances[token] ?? 0;
  const isCrossChain = chain !== "arc";
  // Local Arc send only — CCTP's cross-chain destination address is on a
  // different chain, so "sending to yourself" isn't the same on-chain
  // concern there and is left untouched.
  const isSelfSend = !isCrossChain && !!resolvedAddress && !!address && resolvedAddress.toLowerCase() === address.toLowerCase();

  const valid = resolvedAddress && numericAmount > 0 && numericAmount <= balance && (!isCrossChain || token === "USDC") && !isSelfSend;

  /** A confirmed send is the reliable moment to remember who was paid (it feeds "Send again" on Home). */
  function rememberRecipient() {
    const typed = recipientInput.trim().toLowerCase();
    if (!typed) return;
    const category = typed.startsWith("0x") ? "send-recipient-address" : "send-recipient-username";
    useRecentHistoryStore.getState().addRecent(category, address, typed);
  }

  async function handleSend() {
    if (!valid || !resolvedAddress) return;
    const amountUnits = parseUnits(numericAmount.toFixed(decimals), decimals);
    const feeUnits = parseUnits(fee.toFixed(decimals), decimals);
    const netUnits = amountUnits - feeUnits;
    const shortRecipient = `${resolvedAddress.slice(0, 6)}…${resolvedAddress.slice(-4)}`;
    // Recipient was typed as a username unless it looks like a raw address.
    const recipientLabel = recipientInput.trim().toLowerCase().startsWith("0x") ? shortRecipient : recipientInput.trim();

    if (isCrossChain) {
      const chainConfig = CCTP_CHAINS.find((c) => c.key === chain);
      if (!chainConfig?.domain && chainConfig?.domain !== 0) return;
      const result = await sendCrossChain(netUnits, chainConfig.domain, resolvedAddress, feeUnits);
      if (result) {
        setReceipt({
          kind: "cctp",
          hash: result.hash,
          token,
          netAmount,
          recipientLabel,
          chainLabel: chainConfig.label,
          destinationDomain: result.destinationDomain,
          usedForwarding: result.usedForwarding,
          irisEmpty: result.irisEmpty,
        });
        markFirstActionComplete();
        rememberRecipient();
        notify({
          category: "send",
          title: `Cross-chain send submitted (CCTP)`,
          message: `${formatTokenAmount(netAmount, token)} ${token} burned on Arc for minting to ${shortRecipient} on ${chainConfig.label}.`,
          href: "/transfer",
          // The receipt the green card shows, saved for Profile History. It records only what is confirmed at this moment — the
          // burn on Arc — so there is no "Minting…" text and no mint link (the mint is tracked on the live card, untouched). No fee line.
          receipt: {
            status: "success",
            title: "Sent!",
            rows: [
              { label: "To", value: recipientLabel },
              { label: "Amount", value: `${formatTokenAmount(netAmount, token)} ${token}` },
              { label: "Destination", value: chainConfig.label },
              { label: "Status", value: "Confirmed on Arc" },
            ],
            explorerUrl: `https://testnet.arcscan.app/tx/${result.hash}`,
            explorerLabel: "View burn transaction (Arc)",
            shareTitle: "vLitePay transfer",
            shareText: `Sent ${formatTokenAmount(netAmount, token)} ${token} to ${recipientLabel} on ${chainConfig.label} via vLitePay`,
            shareUrl: `https://testnet.arcscan.app/tx/${result.hash}`,
          },
        });
      }
    } else {
      const hash = await send(token, resolvedAddress, netUnits, feeUnits);
      if (hash) {
        setReceipt({ kind: "local", hash, token, netAmount, recipientLabel });
        markFirstActionComplete();
        rememberRecipient();
        notify({
          category: "send",
          title: "Transfer sent",
          message: `${formatTokenAmount(netAmount, token)} ${token} sent to ${shortRecipient} on Arc.`,
          href: "/transfer",
          // The receipt this success screen shows, saved so Profile History can reopen it. No fee line.
          receipt: {
            status: "success",
            title: "Sent!",
            rows: [
              { label: "To", value: recipientLabel },
              { label: "Amount", value: `${formatTokenAmount(netAmount, token)} ${token}` },
              { label: "Status", value: "Confirmed" },
            ],
            explorerUrl: `https://testnet.arcscan.app/tx/${hash}`,
            explorerLabel: "View on Arc Explorer",
            shareTitle: "vLitePay transfer",
            shareText: `Sent ${formatTokenAmount(netAmount, token)} ${token} to ${recipientLabel} via vLitePay`,
            shareUrl: `https://testnet.arcscan.app/tx/${hash}`,
          },
        });
      }
    }
  }

  function resetSend() {
    setReviewing(false);
    setReceipt(null);
    setMintInfo(null);
    setAmount("");
    setRecipientInput("");
  }

  // Background mint-completion poll for CCTP receipts — never blocks the
  // receipt from showing green immediately after the burn confirms.
  // "Forwarding" burns just need a status check (Circle mints
  // automatically); the fallback (non-forwarding) path actively relays via
  // /api/cctp/relay, which also returns a real destination tx hash once it
  // succeeds. If Iris had nothing for this burn tx at all, we say so
  // honestly instead of implying a normal pending mint.
  useEffect(() => {
    if (!receipt || receipt.kind !== "cctp" || receipt.destinationDomain === undefined) return;

    let cancelled = false;
    setMintInfo(receipt.irisEmpty ? { status: "iris_empty" } : { status: "minting" });

    async function poll() {
      for (let attempt = 0; attempt < 20 && !cancelled; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 6000));
        if (cancelled) return;

        if (receipt!.usedForwarding) {
          const result = await fetchCctpMessageStatus(CCTP_DOMAIN.arc, receipt!.hash);
          if (cancelled) return;
          if (result.status === "complete") {
            // Circle's Forwarding Service mints automatically — Iris's
            // message-status endpoint doesn't hand back a destination tx
            // hash, so we can confirm minting happened without a specific
            // dest link to show (ReceiptCard falls back to the Arc burn
            // link only, per "Else stay green + Arc burn explorer").
            setMintInfo({ status: "minted" });
            return;
          }
          if (result.status === "iris_empty") setMintInfo({ status: "iris_empty" });
        } else {
          try {
            const res = await fetch("/api/cctp/relay", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ burnTxHash: receipt!.hash, destinationDomain: receipt!.destinationDomain }),
            });
            const data = await res.json().catch(() => ({}));
            if (cancelled) return;
            if (data.status === "minted" || data.status === "already_minted") {
              setMintInfo({ status: "minted", destTxHash: data.destTxHash });
              return;
            }
            if (data.status === "iris_empty") setMintInfo({ status: "iris_empty" });
            if (data.status === "not_configured") return; // nothing will change until env is set, stop polling
          } catch {
            // transient network error — keep polling, same as any other missed attempt
          }
        }
      }
    }

    poll();
    return () => {
      cancelled = true;
    };
  }, [receipt]);

  if (receipt) {
    const isCctp = receipt.kind === "cctp";
    const destTxUrl =
      isCctp && mintInfo?.destTxHash && receipt.destinationDomain !== undefined
        ? destinationExplorerTxUrl(receipt.destinationDomain, mintInfo.destTxHash)
        : null;
    const cctpStatusLabel =
      mintInfo?.status === "minted" ? "Minted" : mintInfo?.status === "iris_empty" ? "Sent, confirming on destination" : "Minting…";
    const cctpSubtitle =
      mintInfo?.status === "minted"
        ? `Minted on ${receipt.chainLabel}.`
        : mintInfo?.status === "iris_empty"
          ? `Your ${receipt.token} left Arc. Confirming on ${receipt.chainLabel}. This can take a few minutes.`
          : `Minting on ${receipt.chainLabel}.`;

    return (
      <ReceiptCard
        status="success"
        title="Sent!"
        subtitle={isCctp ? cctpSubtitle : undefined}
        rows={[
          { label: "To", value: receipt.recipientLabel },
          { label: isCctp ? "Net sent" : "Amount", value: `${formatTokenAmount(receipt.netAmount, receipt.token)} ${receipt.token}` },
          ...(isCctp && receipt.chainLabel ? [{ label: "Destination", value: receipt.chainLabel }] : []),
          { label: "Status", value: isCctp ? cctpStatusLabel : "Confirmed" },
        ]}
        explorerUrl={`https://testnet.arcscan.app/tx/${receipt.hash}`}
        explorerLabel={isCctp ? "View burn transaction (Arc)" : "View on Arc Explorer"}
        secondaryExplorerUrl={destTxUrl ?? undefined}
        secondaryExplorerLabel={isCctp && receipt.chainLabel ? `View mint on ${receipt.chainLabel}` : undefined}
        shareTitle="vLitePay transfer"
        shareText={`Sent ${formatTokenAmount(receipt.netAmount, receipt.token)} ${receipt.token} to ${receipt.recipientLabel}${isCctp ? ` on ${receipt.chainLabel}` : ""} via vLitePay`}
        shareUrl={`https://testnet.arcscan.app/tx/${receipt.hash}`}
        onDone={resetSend}
        doneLabel="Send another"
        celebrate
      />
    );
  }

  // Same card treatment and gap as the Swap screen: no inset top-edge line.
  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  // Step 2 — review: everything that will be sent, shown once more before the wallet is asked to sign.
  if (reviewing && valid && resolvedAddress) {
    const destination = isCrossChain ? (CCTP_CHAINS.find((c) => c.key === chain)?.label ?? chain) : "Arc";
    const typed = recipientInput.trim();
    const toLabel = typed.toLowerCase().startsWith("0x") ? `${resolvedAddress.slice(0, 6)}…${resolvedAddress.slice(-4)}` : `@${typed}`;
    return (
      <div className="space-y-4">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted px-1">Step 2 of 2 · Review</p>
        <div className={clsx(cardClass, "text-center space-y-1 py-6")}>
          <p className="text-xs text-ink-muted">You&apos;re sending</p>
          <p className="stat-mono text-4xl font-bold tracking-[-0.03em]">
            {formatTokenAmount(numericAmount, token)} {token}
          </p>
          <p className="text-xs text-ink-muted stat-mono">≈{formatLocal(usdValue)}</p>
        </div>
        <div className={clsx(cardClass, "text-sm space-y-2")}>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">To</span>
            <span className="font-semibold text-right break-all">{toLabel}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Network</span>
            <span className="font-medium">{destination}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
            <span className="stat-mono">
              {formatTokenAmount(fee, token)} {token}
            </span>
          </div>
          <div className="flex justify-between gap-3 border-t border-black/[0.06] dark:border-white/10 pt-2 font-semibold">
            <span>Recipient receives</span>
            <span className="stat-mono">
              {formatTokenAmount(Math.max(netAmount, 0), token)} {token}
            </span>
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
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4">
        {/* Card 1 — Send to */}
        <div className={clsx(cardClass, "z-30")}>
          <RecipientInput value={recipientInput} onChange={setRecipientInput} onResolvedAddress={setResolvedAddress} />
        </div>

        {/* Card 2 — Token, destination chain + CCTP note, amount */}
        <div className={clsx(cardClass, "z-20 space-y-4")}>
      <div className="flex items-center justify-between gap-3">
        <label className="text-xs text-ink-muted">Token</label>
        <div ref={tokenPickerRef} className="relative">
          <button
            type="button"
            onClick={() => setTokenMenuOpen((v) => !v)}
            aria-haspopup="listbox"
            aria-expanded={tokenMenuOpen}
            className="glass-panel-flush rounded-2xl pl-2.5 pr-2 py-1.5 flex items-center gap-2"
          >
            <TokenIcon symbol={token} size={24} />
            <span className="font-semibold text-sm">{token}</span>
            <ChevronDown size={16} className={clsx("text-ink-muted transition-transform", tokenMenuOpen && "rotate-180")} />
          </button>
          {tokenMenuOpen && (
            <div className="menu-panel absolute right-0 top-full mt-2 z-30 w-44 p-1 space-y-0.5" role="listbox">
              {(Object.keys(TOKENS) as TokenSymbol[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="option"
                  aria-selected={token === t}
                  onClick={() => {
                    setToken(t);
                    if (t !== "USDC") setChain("arc");
                    setTokenMenuOpen(false);
                  }}
                  className={clsx(
                    "w-full rounded-xl px-3 py-2 flex items-center gap-2 text-sm font-semibold text-left transition-colors",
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
      </div>

      {token === "USDC" && <ChainSelector value={chain} onChange={setChain} />}

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="text-xs text-ink-muted">Amount</label>
          <button onClick={() => setAmount(String(balance))} className="text-xs font-semibold text-vlite-purple dark:text-vlite-cyan hover:underline">
            Max
          </button>
        </div>
        <input
          type="number"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          className="w-full stat-mono text-3xl font-bold bg-transparent outline-none border-b-2 border-white/20 dark:border-white/10 focus:border-vlite-cyan pb-2"
        />
        <p className="text-xs text-ink-muted mt-1.5 stat-mono">
          Balance: {formatTokenAmount(balance, token)} {token} · ≈{formatLocal(usdValue)}
        </p>
      </div>

        </div>

        {/* Card 3 — Receipt (only once there is an amount; no zero fee rows before that) */}
        {numericAmount > 0 && (
          <div className={clsx(cardClass, "z-10 text-sm space-y-1.5")}>
            <div className="flex justify-between">
              <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
              <span className="stat-mono">{formatTokenAmount(fee, token)} {token}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>Recipient receives</span>
              <span className="stat-mono">{formatTokenAmount(Math.max(netAmount, 0), token)} {token}</span>
            </div>
          </div>
        )}
      </div>

      <ErrorNotice message={error} />
      {isSelfSend && <p className="text-sm text-danger">You can't send to yourself.</p>}

      <button onClick={() => setReviewing(true)} disabled={!valid || busy} className="btn-vlite-primary w-full">
        Review
      </button>
    </div>
  );
}
