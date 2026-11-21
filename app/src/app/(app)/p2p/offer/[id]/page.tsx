"use client";

import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useReadContract, useAccount } from "wagmi";
import { parseUnits } from "viem";
import { motion } from "framer-motion";
import { ShieldCheck, Clock } from "lucide-react";
import clsx from "clsx";
import { CONTRACTS, TOKENS } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";
import { Offer, OfferSide } from "@/lib/types/p2p";
import { AmountEntryPanel } from "@/components/p2p/AmountEntryPanel";
import { OfferAcceptSheet } from "@/components/p2p/OfferAcceptSheet";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useAllowance } from "@/hooks/useAllowance";
import { useEscrowActions } from "@/hooks/useEscrowActions";
import { useProtocolFee } from "@/hooks/useProtocolFee";
import { useMerchantAvatars } from "@/hooks/useMerchantAvatars";
import { MerchantAvatar } from "@/components/p2p/MerchantAvatar";
import { parseTerms } from "@/lib/paymentMethods";
import { useMerchantApprovals } from "@/hooks/useMerchantApprovals";
import { useUsernameOf } from "@/hooks/useUsernameRegistry";
import { useVLiteStore } from "@/store/useVLiteStore";
import { notify } from "@/lib/notify";

export default function OfferDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const offerId = BigInt(params.id);
  const { address } = useAccount();

  const { data: rawOffer, isLoading } = useReadContract({
    address: CONTRACTS.p2pEscrow,
    abi: p2pEscrowAbi,
    functionName: "getOffer",
    args: [offerId],
    query: { enabled: !!CONTRACTS.p2pEscrow },
  });

  const offer: Offer | null = useMemo(() => {
    if (!rawOffer) return null;
    const o = rawOffer as any;
    const symbol = (Object.keys(TOKENS) as (keyof typeof TOKENS)[]).find(
      (s) => TOKENS[s].address.toLowerCase() === o.token.toLowerCase()
    );
    return { ...o, tokenSymbol: symbol ?? "USDC" };
  }, [rawOffer]);

  const { balances } = useTokenBalances();
  const { rates } = useExchangeRates();
  const { makerFeeBps, takerFeeBps } = useProtocolFee();
  const { allowance, refetch: refetchAllowance } = useAllowance(offer?.tokenSymbol ?? "USDC");
  const { approveToken, acceptOffer, busy, error } = useEscrowActions();
  // Resolved from Supabase by merchant address — works for any viewer, not
  // just the merchant viewing their own offer (see hooks/useMerchantAvatars.ts).
  const merchantAvatars = useMerchantAvatars([offer?.merchant]);
  // Same on-chain reverseResolve lookup OfferCard already uses — falls back
  // to the truncated address below when the merchant has no username.
  const { data: merchantUsername } = useUsernameOf(offer?.merchant);
  const setActiveTradeId = useVLiteStore((s) => s.setActiveTradeId);

  const [amount, setAmount] = useState("");
  const [useAlternateTimer, setUseAlternateTimer] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  // "isDepositor" means the current user is the one locking crypto into escrow when
  // accepting this offer — i.e. the maker/seller side of the fee model, who pays the
  // maker fee on top of the trade amount. The buyer (taker) never pays anything extra.
  const isDepositor = offer?.side === OfferSide.MerchantBuys;
  const isOwnOffer = !!offer && !!address && offer.merchant.toLowerCase() === address.toLowerCase();
  // Buy and Sell (Accept) are off while the merchant is not currently approved. Unknown read = not restricted.
  const merchantApprovals = useMerchantApprovals([offer?.merchant]);
  const merchantRestricted = !!offer && merchantApprovals[offer.merchant.toLowerCase()] === false;
  const decimals = offer ? TOKENS[offer.tokenSymbol].decimals : 6;
  const numericAmount = Number(amount) || 0;
  const amountUnits = offer && amount ? (() => {
    try {
      return parseUnits(amount, decimals);
    } catch {
      return 0n;
    }
  })() : 0n;

  // Mirrors the contract's exact integer math — (amount * feeBps) / 10_000 — so the
  // approval/deposit total always matches what P2PEscrow will actually pull.
  const makerFeeUnits = (amountUnits * BigInt(makerFeeBps)) / 10_000n;
  const depositTotalUnits = amountUnits + makerFeeUnits;
  const needsApproval = isDepositor && allowance < depositTotalUnits;

  const rate = offer ? Number(offer.rate) / 1e18 : 0;
  const fiatValue = numericAmount * rate;
  const fiatAmountScaled = BigInt(Math.round(fiatValue * 100)); // 2dp-scaled, matches contract's informational fiatAmount

  const min = offer ? Number(offer.minAmount) / 10 ** decimals : 0;
  const max = offer ? Number(offer.maxAmount) / 10 ** decimals : 0;
  const makerFeeAmount = numericAmount * (makerFeeBps / 10_000);
  const totalDebitIfDepositor = numericAmount + makerFeeAmount;
  // Over the offer's max: named explicitly, and the button is already off (it requires numericAmount <= max).
  const aboveMax = !!offer && numericAmount > max;
  const valid =
    offer &&
    numericAmount >= min &&
    numericAmount <= max &&
    (!isDepositor || totalDebitIfDepositor <= (balances[offer.tokenSymbol] ?? 0));

  async function handleAccept() {
    if (!offer || !valid || isOwnOffer || merchantRestricted) return;

    if (needsApproval) {
      const approved = await approveToken(offer.tokenSymbol, depositTotalUnits);
      if (!approved) return;
      await refetchAllowance();
    }

    const result = await acceptOffer(offerId, amountUnits, fiatAmountScaled, useAlternateTimer);
    if (result?.tradeId != null) {
      setActiveTradeId(Number(result.tradeId));
      notify({
        category: "p2p_trade",
        title: "Offer accepted — funds locked",
        message: isDepositor
          ? `${amount} ${offer.tokenSymbol} (plus a ${(makerFeeBps / 100).toFixed(2)}% maker fee) is now held in escrow for trade #${result.tradeId}.`
          : `${amount} ${offer.tokenSymbol} is now held in escrow for trade #${result.tradeId}.`,
        href: `/p2p/trade/${result.tradeId}`,
      });
      router.push(`/p2p/trade/${result.tradeId}`);
    }
  }

  if (isLoading || !offer) {
    return (
      <OfferAcceptSheet>
        <div key={params.id} className="glass-panel h-64 animate-pulse bg-white/40 dark:bg-white/5" />
      </OfferAcceptSheet>
    );
  }

  // Human terms without the trailing PAY: line, plus the accepted payment-method labels from it (none for older offers).
  const { text: termsText, methods: payMethods } = parseTerms(offer.terms);

  return (
    <OfferAcceptSheet
      footer={
        <div className="space-y-3">
        {aboveMax && <p className="text-sm text-danger text-center">Above this offer&apos;s max.</p>}
        <ErrorNotice message={error} />

        <button onClick={handleAccept} disabled={isOwnOffer || merchantRestricted || !valid || busy || !address} className="btn-vlite-primary w-full">
          {isOwnOffer
            ? "This is your offer"
            : merchantRestricted
            ? "Merchant restricted"
            : !address
            ? "Connect wallet to trade"
            : busy
            ? "Confirming…"
            : needsApproval
            ? `Approve & Accept Offer`
            : `Accept Offer`}
        </button>
        </div>
      }
    >
    <div key={params.id} className="space-y-4 pb-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass-panel p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <MerchantAvatar
              url={merchantAvatars[offer.merchant.toLowerCase()]}
              alt={offer.merchant}
              initials={offer.merchant.slice(2, 4).toUpperCase()}
              className="h-12 w-12"
            />
            <div>
              <div className="flex items-center gap-1.5 font-medium">
                {merchantUsername || `${offer.merchant.slice(0, 6)}…${offer.merchant.slice(-4)}`}
                <ShieldCheck size={14} className="text-success" />
              </div>
              <p className="text-xs text-ink-muted">
                {offer.tradesCount.toString()} trades · {formatTokenAmount(Number(offer.volume) / 10 ** decimals, offer.tokenSymbol)} {offer.tokenSymbol} volume
              </p>
            </div>
          </div>
          <span className={clsx("pill", isDepositor ? "bg-vlite-purple/15 text-vlite-purple" : "bg-vlite-cyan/15 text-vlite-cyan")}>
            {isDepositor ? "You sell" : "You buy"}
          </span>
        </div>

        {termsText && (
          <div className="mt-4 rounded-2xl bg-white/40 dark:bg-white/5 p-3">
            {/* About two lines by default; "More" only appears when the note is long enough to be cut. */}
            <p className={clsx("text-sm text-ink-muted", !termsOpen && "line-clamp-2")}>{termsText}</p>
            {(termsText.length > 90 || termsText.includes("\n")) && (
              <button
                type="button"
                onClick={() => setTermsOpen((v) => !v)}
                className="mt-1 text-xs font-semibold text-vlite-purple dark:text-vlite-cyan hover:underline"
              >
                {termsOpen ? "Less" : "More"}
              </button>
            )}
        {payMethods.length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {payMethods.map((m) => (
              <span
                key={m}
                className="rounded-full border border-white/30 dark:border-white/10 bg-white/50 dark:bg-white/5 px-3 py-1 text-xs font-medium"
              >
                {m}
              </span>
            ))}
          </div>
        )}
          </div>
        )}
      </motion.div>

      <AmountEntryPanel
        offer={offer}
        amount={amount}
        onAmountChange={setAmount}
        balance={balances[offer.tokenSymbol] ?? 0}
        usdPrice={rates.crypto[offer.tokenSymbol]}
        isDepositor={isDepositor}
        makerFeeBps={makerFeeBps}
        takerFeeBps={takerFeeBps}
      />

      <div className="glass-panel p-4">
        <p className="text-sm font-medium mb-2 flex items-center gap-1.5">
          <Clock size={14} className="text-vlite-gold" /> Release window
        </p>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: "24 hours", alt: false },
            { label: "48 hours", alt: true },
          ].map((opt) => (
            <button
              key={opt.label}
              onClick={() => setUseAlternateTimer(opt.alt)}
              className={clsx(
                "rounded-xl py-2.5 text-sm font-medium transition-colors",
                useAlternateTimer === opt.alt ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-muted"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-ink-muted text-center px-4">
        All amounts above are shown before you confirm — nothing is locked in escrow until you accept.
      </p>
    </div>
    </OfferAcceptSheet>
  );
}
