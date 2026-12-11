"use client";

import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAccount, useReadContract } from "wagmi";
import { formatUnits } from "viem";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Copy, ExternalLink } from "lucide-react";
import { useTrade } from "@/hooks/useTrade";
import { useHasRated } from "@/hooks/useHasRated";
import { useEscrowActions } from "@/hooks/useEscrowActions";
import { useVLiteStore } from "@/store/useVLiteStore";
import { notify } from "@/lib/notify";
import { TradeStatus } from "@/lib/types/p2p";
import { TOKENS, CONTRACTS } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";
import { formatTokenAmount } from "@/lib/utils";
import { TradeStatusStepper } from "@/components/p2p/TradeStatusStepper";
import { TradeTimer } from "@/components/p2p/TradeTimer";
import { TradeChat } from "@/components/p2p/TradeChat";
import { TradeMerchantHeader } from "@/components/p2p/TradeMerchantHeader";
import { useUsernameOf } from "@/hooks/useUsernameRegistry";
import { DisputeModal } from "@/components/p2p/DisputeModal";
import { RatingModal } from "@/components/p2p/RatingModal";

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export default function TradeDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const tradeId = Number(params.id);
  const { address } = useAccount();

  const { trade, timeRemainingSec, refetch } = useTrade(tradeId);
  const { hasRated, refetch: refetchRated } = useHasRated(trade ? BigInt(tradeId) : null);

  // The trade struct has no merchant field — the merchant is the offer's
  // owner. Read-only, existing getOffer ABI entry; used only to stop the
  // merchant rating their own trade in RatingModal.
  const { data: rawOffer } = useReadContract({
    address: CONTRACTS.p2pEscrow,
    abi: p2pEscrowAbi,
    functionName: "getOffer",
    args: trade ? [trade.offerId] : undefined,
    query: { enabled: !!CONTRACTS.p2pEscrow && !!trade },
  });
  const isOwnTrade =
    !!address && !!rawOffer && (rawOffer as any).merchant?.toLowerCase() === address.toLowerCase();
  const { markFiatSent, releaseFunds, cancelTrade, busy, busyAction, confirming, error } = useEscrowActions();
  // "Confirm release" dialog — the Release funds button opens it; only its own Release funds button runs the release.
  const [confirmRelease, setConfirmRelease] = useState(false);
  const setActiveTradeId = useVLiteStore((s) => s.setActiveTradeId);
  const markFirstActionComplete = useVLiteStore((s) => s.markFirstActionComplete);

  // Track this as the user's active trade for the persistent banner elsewhere in the app.
  useEffect(() => {
    if (trade && trade.status !== TradeStatus.Released && trade.status !== TradeStatus.Cancelled && trade.status !== TradeStatus.Resolved) {
      setActiveTradeId(tradeId);
    }
  }, [trade, tradeId, setActiveTradeId]);

  const myRole: "buyer" | "seller" | null = useMemo(() => {
    if (!trade || !address) return null;
    if (address.toLowerCase() === trade.cryptoBuyer.toLowerCase()) return "buyer";
    if (address.toLowerCase() === trade.cryptoSeller.toLowerCase()) return "seller";
    return null;
  }, [trade, address]);

  // Counterparty row: username when registered, abbreviated address otherwise (hook sits above the early return below).
  const counterpartyAddress = trade ? (myRole === "buyer" ? trade.cryptoSeller : trade.cryptoBuyer) : undefined;
  const { data: counterpartyUsername } = useUsernameOf(counterpartyAddress);

  // Notify the counterparty of status changes they didn't personally trigger
  // (the actor themselves is notified directly from handleAction below).
  const prevStatusRef = useRef<TradeStatus | null>(null);
  useEffect(() => {
    if (!trade || !myRole) return;
    const prev = prevStatusRef.current;
    prevStatusRef.current = trade.status;
    if (prev === null || prev === trade.status) return;

    if (trade.status === TradeStatus.FiatMarked && myRole === "seller") {
      notify({
        category: "escrow",
        title: `Buyer marked fiat sent, trade #${tradeId}`,
        message: "Verify you've received the fiat payment, then release the escrowed funds.",
        href: `/p2p/trade/${tradeId}`,
      });
    } else if (trade.status === TradeStatus.Released && myRole === "buyer") {
      markFirstActionComplete();
      notify({
        category: "escrow",
        title: `Funds released, trade #${tradeId}`,
        message: "The seller released your escrowed funds. Trade complete!",
        href: `/p2p/trade/${tradeId}`,
      });
    } else if (trade.status === TradeStatus.Disputed) {
      notify({
        category: "escrow",
        title: `Trade disputed, trade #${tradeId}`,
        message: "The counterparty raised a dispute. An arbiter will review this trade.",
        href: `/p2p/trade/${tradeId}`,
      });
    } else if (trade.status === TradeStatus.Resolved) {
      notify({
        category: "escrow",
        title: `Dispute resolved, trade #${tradeId}`,
        message: "An arbiter has resolved this trade's dispute.",
        href: `/p2p/trade/${tradeId}`,
      });
    }
  }, [trade?.status, myRole, tradeId, markFirstActionComplete]);

  if (!trade) {
    return <div className="glass-panel h-64 animate-pulse bg-white/40 dark:bg-white/5 mt-4" />;
  }

  const token = TOKENS[trade.tokenSymbol];
  const amount = formatTokenAmount(Number(formatUnits(trade.amount, token.decimals)), trade.tokenSymbol);
  const fiatAmount = Number(trade.fiatAmount) / 100;
  const settled = trade.status === TradeStatus.Released || trade.status === TradeStatus.Resolved;
  const counterparty = myRole === "buyer" ? trade.cryptoSeller : trade.cryptoBuyer;

  async function handleAction(action: "markFiatSent" | "release" | "cancel") {
    let hash;
    if (action === "markFiatSent") hash = await markFiatSent(BigInt(tradeId));
    if (action === "release") hash = await releaseFunds(BigInt(tradeId));
    if (action === "cancel") hash = await cancelTrade(BigInt(tradeId));
    if (hash) {
      refetch();
      if (action === "markFiatSent") {
        notify({
          category: "p2p_trade",
          title: `Fiat marked as sent, trade #${tradeId}`,
          message: "Waiting for the seller to verify and release the escrowed funds.",
          href: `/p2p/trade/${tradeId}`,
        });
      } else if (action === "release") {
        markFirstActionComplete();
        notify({
          category: "p2p_trade",
          title: `Funds released, trade #${tradeId}`,
          message: "You've released the escrowed funds to the buyer.",
          href: `/p2p/trade/${tradeId}`,
        });
      } else if (action === "cancel") {
        notify({
          category: "escrow",
          title: `Trade cancelled, trade #${tradeId}`,
          message: "The escrowed funds have been returned.",
          href: `/p2p/trade/${tradeId}`,
        });
      }
    }
  }

  return (
    <div className="space-y-4 animate-slide-up pb-6">
      <button
        onClick={() => router.push("/p2p")}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink-light dark:hover:text-ink-dark transition-colors"
      >
        <ArrowLeft size={15} /> Back to P2P
      </button>

      <TradeStatusStepper status={trade.status} />

      {(trade.status === TradeStatus.Locked || trade.status === TradeStatus.FiatMarked) && (
        <TradeTimer secondsLeft={timeRemainingSec} totalSeconds={Number(trade.timerDuration)} />
      )}

      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-panel p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-muted">Amount</span>
          <span className="stat-mono text-base font-semibold tracking-tight">
            {amount} {trade.tokenSymbol}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-muted">Fiat value</span>
          <span className="stat-mono text-base font-semibold tracking-tight">
            {fiatAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })} {trade.fiatCurrency}
          </span>
        </div>
        {(trade.makerFeeAmount > 0n || trade.takerFeeAmount > 0n) && (
          <div className="flex items-center justify-between gap-3 text-xs text-ink-muted">
            <span>Fee (paid by seller{trade.takerFeeAmount > 0n ? " + buyer" : ""})</span>
            <span className="stat-mono">
              {formatTokenAmount(Number(formatUnits(trade.makerFeeAmount + trade.takerFeeAmount, token.decimals)), trade.tokenSymbol)} {trade.tokenSymbol}
            </span>
          </div>
        )}
        <div className="h-px bg-black/[0.06] dark:bg-white/8" />
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-muted">{myRole === "buyer" ? "Seller" : "Buyer"}</span>
          <span className="stat-mono text-sm flex items-center gap-1.5 font-medium">
            {(counterpartyUsername as string | undefined) || shortAddr(counterparty)}
            <button
              onClick={() => navigator.clipboard.writeText((counterpartyUsername as string | undefined) || counterparty)}
              aria-label={counterpartyUsername ? "Copy username" : "Copy address"}
              className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              <Copy size={12} className="text-ink-muted" />
            </button>
          </span>
        </div>
        <a
          href={`https://testnet.arcscan.app/address/${counterparty}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-vlite-purple dark:text-vlite-cyan hover:underline"
        >
          View on ArcScan <ExternalLink size={11} />
        </a>
      </motion.div>

      <ErrorNotice message={error} />

      {/* --- Role-based actions ---
          markFiatSent/releaseFunds/cancelTrade all share one
          useEscrowActions() instance above, so busy/confirming alone would
          light up every button whenever ANY of the three is running. Each
          button below gates on busyAction === its own action name too, so
          e.g. clicking "I have sent the fiat" never makes Cancel show
          "Cancelling…" or go disabled, and vice versa. Raise a dispute
          (DisputeModal) and the rating flow (RatingModal) each already call
          their own separate useEscrowActions() instance, so they were
          already isolated from this and needed no change. */}
      {trade.status === TradeStatus.Locked && myRole === "buyer" && (
        <button
          onClick={() => handleAction("markFiatSent")}
          disabled={busy && busyAction === "markFiatSent"}
          className="btn-vlite-primary w-full"
        >
          {busy && busyAction === "markFiatSent" ? "Confirming…" : "I have sent the fiat"}
        </button>
      )}

      {trade.status === TradeStatus.FiatMarked && myRole === "seller" && (
        <>
          <button
            onClick={() => setConfirmRelease(true)}
            disabled={busy && busyAction === "releaseFunds"}
            className="btn-vlite-primary w-full"
          >
            {busy && busyAction === "releaseFunds" ? "Confirming…" : "Release funds"}
          </button>
          <AnimatePresence>
            {confirmRelease && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="confirm-release-title"
                className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-4"
                onClick={() => setConfirmRelease(false)}
              >
                <motion.div
                  initial={{ opacity: 0, y: 40, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 40, scale: 0.96 }}
                  transition={{ type: "spring", damping: 22, stiffness: 260 }}
                  onClick={(e) => e.stopPropagation()}
                  className="glass-panel w-full max-w-sm p-6 space-y-4"
                >
                  <h3 id="confirm-release-title" className="font-semibold text-lg tracking-tight">
                    Confirm release
                  </h3>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Have you received the payment in your bank app? Releasing will send the crypto to the buyer. This cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setConfirmRelease(false);
                        handleAction("release");
                      }}
                      className="btn-vlite-primary flex-1"
                    >
                      Release funds
                    </button>
                    <button onClick={() => setConfirmRelease(false)} className="btn-vlite-secondary flex-1">
                      Cancel
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {trade.status === TradeStatus.Locked && myRole && (
        <button
          onClick={() => handleAction("cancel")}
          disabled={busy && busyAction === "cancelTrade"}
          className="btn-vlite-secondary w-full"
        >
          {busy && busyAction === "cancelTrade" ? (confirming ? "Confirming on-chain…" : "Cancelling…") : "Cancel trade"}
        </button>
      )}

      {(trade.status === TradeStatus.Locked || trade.status === TradeStatus.FiatMarked) && (
        <DisputeModal tradeId={BigInt(tradeId)} onResolved={refetch} />
      )}

      {myRole && (
        <TradeChat
          tradeId={tradeId}
          myRole={myRole}
          header={
            rawOffer ? (
              <TradeMerchantHeader merchant={(rawOffer as any).merchant} terms={(rawOffer as any).terms} />
            ) : undefined
          }
        />
      )}

      {settled && myRole && <RatingModal tradeId={BigInt(tradeId)} alreadyRated={hasRated} isOwnTrade={isOwnTrade} onSubmitted={refetchRated} />}
    </div>
  );
}
