"use client";

import { useEffect, useMemo, useState } from "react";
import { parseUnits } from "viem";
import { useAccount } from "wagmi";
import clsx from "clsx";
import { AIRTIME_COUNTRIES, TOKENS, TokenSymbol } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { formatLocalAmount, deriveLocalCurrencyToUsdRate, deriveBillerLocalRange } from "@/lib/reloadlyFormat";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useAirtimeFee } from "@/hooks/useAirtimeFee";
import { useAirtimePurchase, AirtimePurchaseResult } from "@/hooks/useAirtimePurchase";
import { useTvBillPurchase, TvBillPurchaseResult } from "@/hooks/useTvBillPurchase";
import { useElectricityBillPurchase, ElectricityBillPurchaseResult } from "@/hooks/useElectricityBillPurchase";
import { useReloadlyStatusPoll } from "@/hooks/useReloadlyStatus";
import { useReloadlyOperators } from "@/hooks/useReloadlyOperators";
import { useReloadlyTvBillers } from "@/hooks/useReloadlyTvBillers";
import { useReloadlyElectricityBillers } from "@/hooks/useReloadlyElectricityBillers";
import { ReloadlyOperator, ReloadlyBiller } from "@/lib/types/reloadly";
import { CategoryTabs, TopupCategory } from "@/components/airtime/CategoryTabs";
import { OperatorSelector } from "@/components/airtime/OperatorSelector";
import { TvBillerSelector } from "@/components/airtime/TvBillerSelector";
import { ElectricityBillerSelector } from "@/components/airtime/ElectricityBillerSelector";
import { PackageGrid } from "@/components/airtime/PackageGrid";
import { BillAmountInput } from "@/components/airtime/BillAmountInput";
import { TokenIcon } from "@/components/TokenIcon";
import { ReceiptCard, ReceiptStatus } from "@/components/ReceiptCard";
import { RecentSuggestions } from "@/components/shared/RecentSuggestions";
import { useRecentHistoryStore } from "@/store/useRecentHistoryStore";
import { notify } from "@/lib/notify";
import { useVLiteStore } from "@/store/useVLiteStore";

const PAYABLE_TOKENS: TokenSymbol[] = ["USDC", "EURC"];

function maskAccountNumber(value: string) {
  const digits = value.trim();
  if (digits.length <= 4) return digits;
  return `${"•".repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export default function TopUpPage() {
  const { address } = useAccount();
  const { balances } = useTokenBalances();
  const { rates } = useExchangeRates();
  const { feeBps } = useAirtimeFee();
  const { purchase, busy, error, step } = useAirtimePurchase();
  const markFirstActionComplete = useVLiteStore((s) => s.markFirstActionComplete);
  const addRecentPhone = useRecentHistoryStore((s) => s.addRecent);
  const recentPhones = useRecentHistoryStore((s) => s.getRecent("topup-phone", address));

  const [country, setCountry] = useState<string>(AIRTIME_COUNTRIES[0].code);
  const [mode, setMode] = useState<"airtime" | "data">("airtime");
  const [phone, setPhone] = useState("");
  const [selectedOperator, setSelectedOperator] = useState<ReloadlyOperator | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [purchaseResult, setPurchaseResult] = useState<AirtimePurchaseResult | null>(null);
  const [purchasedLabel, setPurchasedLabel] = useState<{ phone: string; operator: string; mode: "airtime" | "data"; amount: number } | null>(null);

  // --- Category tabs (Airtime | Data | TV) ---
  // `category` is the tab selection; `mode` above is untouched and still
  // drives the entire airtime/data pay/poll/receipt path exactly as it did
  // before — selecting the Airtime/Data tab just keeps `mode` in sync with
  // it. TV is a fully separate branch below with its own state, purchase
  // hook, and receipt.
  const [category, setCategory] = useState<TopupCategory>("airtime");

  function handleCategoryChange(next: TopupCategory) {
    setCategory(next);
    if (next === "airtime" || next === "data") setMode(next);
  }

  const { operators, loading: operatorsLoading, error: operatorsError } = useReloadlyOperators(country);

  const filteredOperators = useMemo(
    () => operators.filter((op) => (mode === "data" ? op.data : !op.data)),
    [operators, mode]
  );

  // Reset downstream selections whenever their upstream input changes.
  useEffect(() => {
    setSelectedOperator(null);
    setAmount(null);
  }, [country, mode]);

  // Notify on purchase failure — driven by the hook's own error state rather
  // than a value captured inside handleSubmit's closure, so it always reflects
  // the latest attempt.
  useEffect(() => {
    if (error) {
      notify({
        category: "airtime",
        title: `${mode === "data" ? "Data" : "Airtime"} top-up failed`,
        message: error,
        href: "/topup",
      });
    }
  }, [error]);

  useEffect(() => {
    setAmount(null);
  }, [selectedOperator?.id]);

  const numericUsd = amount ?? 0;
  const fee = numericUsd * (feeBps / 10_000);
  const totalUsd = numericUsd + fee;
  const tokenPrice = rates.crypto[token];
  const totalTokenAmount = tokenPrice > 0 ? totalUsd / tokenPrice : 0;

  const valid = !!selectedOperator && numericUsd > 0 && phone.length >= 6 && totalTokenAmount <= (balances[token] ?? 0);

  async function handleSubmit() {
    if (!selectedOperator) return;
    const tokenUnits = parseUnits(totalTokenAmount.toFixed(TOKENS[token].decimals), TOKENS[token].decimals);
    const result = await purchase({
      tokenSymbol: token,
      tokenAmount: tokenUnits,
      operatorId: selectedOperator.id,
      amount: numericUsd,
      recipientPhone: phone,
      recipientCountryCode: country,
    });
    if (result) {
      setPurchaseResult(result);
      setPurchasedLabel({ phone, operator: selectedOperator.name, mode, amount: numericUsd });
      markFirstActionComplete();
      addRecentPhone("topup-phone", address, phone);
      notify({
        category: "airtime",
        title: `${mode === "data" ? "Data" : "Airtime"} top-up submitted`,
        message: `$${numericUsd.toFixed(2)} to ${phone} via ${selectedOperator.name} is confirmed on-chain and sent to the provider.`,
        href: "/topup",
      });
    }
  }

  const { status: reloadlyStatus } = useReloadlyStatusPoll(
    purchaseResult?.transactionId ?? null,
    purchaseResult?.status ?? null
  );

  const receiptStatus: ReceiptStatus =
    reloadlyStatus === "SUCCESSFUL" ? "success" : reloadlyStatus === "FAILED" || reloadlyStatus === "REFUNDED" ? "failed" : "pending";

  // Notify once the provider's real status lands — separate from the
  // "submitted" notification fired at handleSubmit, which only confirms
  // the on-chain payment went through, not that airtime/data was delivered.
  useEffect(() => {
    if (!purchaseResult) return;
    if (receiptStatus === "success") {
      notify({
        category: "airtime",
        title: `${purchasedLabel?.mode === "data" ? "Data" : "Airtime"} sent`,
        message: `${purchasedLabel?.operator ?? "Your provider"} confirmed delivery to ${purchasedLabel?.phone ?? "the recipient"}.`,
        href: "/topup",
        // The success receipt, saved for Profile History (only now that the provider confirmed — never for pending).
        receipt: purchasedLabel
          ? {
              status: "success",
              title: `${purchasedLabel.mode === "data" ? "Data" : "Airtime"} sent`,
              subtitle: `${purchasedLabel.operator} confirmed delivery to ${purchasedLabel.phone}.`,
              rows: [
                { label: "Phone", value: purchasedLabel.phone, mono: true },
                { label: "Operator", value: purchasedLabel.operator },
                { label: purchasedLabel.mode === "data" ? "Package amount" : "Amount", value: `$${purchasedLabel.amount.toFixed(2)}` },
                ...(purchaseResult.transactionId ? [{ label: "Reloadly transaction", value: purchaseResult.transactionId, mono: true }] : []),
                { label: "Chain transaction", value: purchaseResult.hash, mono: true },
              ],
            }
          : undefined,
      });
    } else if (receiptStatus === "failed") {
      notify({
        category: "airtime",
        title: `${purchasedLabel?.mode === "data" ? "Data" : "Airtime"} top-up failed`,
        message: "The provider couldn't complete this top-up after your payment was confirmed on-chain.",
        href: "/topup",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiptStatus]);

  function resetTopup() {
    setPurchaseResult(null);
    setPurchasedLabel(null);
    setAmount(null);
  }

  // --- TV (Reloadly Utility Payments API — separate from everything above) ---
  const { billers, loading: billersLoading, error: billersError } = useReloadlyTvBillers(country);
  // TV tab is always shown now — an empty/failed billers list for this
  // country is communicated inline (TvBillerSelector's own empty state),
  // not by hiding the tab. See useReloadlyTvBillers.ts for the console log
  // of the /tv/billers request URL + response status.

  const [selectedBiller, setSelectedBiller] = useState<ReloadlyBiller | null>(null);
  const [subscriberAccountNumber, setSubscriberAccountNumber] = useState("");
  const [tvAmount, setTvAmount] = useState<number | null>(null); // local currency (biller.localTransactionCurrencyCode), not USD
  const { purchase: purchaseTv, busy: tvBusy, error: tvError, step: tvStep } = useTvBillPurchase();
  const [tvPurchaseResult, setTvPurchaseResult] = useState<TvBillPurchaseResult | null>(null);
  const [tvPurchasedLabel, setTvPurchasedLabel] = useState<{
    biller: string;
    account: string;
    localAmount: number;
    localCode: string | null | undefined;
  } | null>(null);

  useEffect(() => {
    setSelectedBiller(null);
    setSubscriberAccountNumber("");
    setTvAmount(null);
  }, [country]);

  // Same reset-on-selection-change as Airtime/Data's
  // useEffect(() => setAmount(null), [selectedOperator?.id]) above.
  useEffect(() => {
    setTvAmount(null);
  }, [selectedBiller?.id]);

  useEffect(() => {
    if (tvError) {
      notify({ category: "airtime", title: "TV bill payment failed", message: tvError, href: "/topup" });
    }
  }, [tvError]);

  // BUG FIX: Reloadly's Utility Payments API rejects a USD amount with
  // useLocalAmount:false — it requires the bill to be paid in the
  // biller's own local currency (useLocalAmount:true). tvAmount is now
  // that local-currency figure directly (see BillAmountInput.tsx); the
  // USD-equivalent below exists ONLY to size the on-chain USDC/EURC
  // charge (fee + treasury transfer), and is never sent to Reloadly —
  // handleTvSubmit below sends tvNumericLocal, not this.
  const tvNumericLocal = tvAmount ?? 0;
  const tvRate = selectedBiller ? deriveLocalCurrencyToUsdRate(selectedBiller, rates.fiat) : null;
  const tvRange = selectedBiller ? deriveBillerLocalRange(selectedBiller) : { min: null, max: null };
  const tvInRange = tvNumericLocal > 0 && (tvRange.min == null || tvNumericLocal >= tvRange.min) && (tvRange.max == null || tvNumericLocal <= tvRange.max);
  const tvNumericUsd = tvRate ? tvNumericLocal / tvRate : 0;
  // Platform fee stays exactly as Airtime/Data (existing airtimeFeeBps —
  // no separate tvFeeBps), computed on that USD-equivalent estimate.
  const tvFee = tvNumericUsd * (feeBps / 10_000);
  const tvTotalUsd = tvNumericUsd + tvFee;
  const tvTotalTokenAmount = tokenPrice > 0 ? tvTotalUsd / tokenPrice : 0;
  const tvValid =
    !!selectedBiller &&
    !!tvRate &&
    tvInRange &&
    subscriberAccountNumber.trim().length >= 4 &&
    tvTotalTokenAmount <= (balances[token] ?? 0);

  async function handleTvSubmit() {
    if (!selectedBiller) return;
    const tokenUnits = parseUnits(tvTotalTokenAmount.toFixed(TOKENS[token].decimals), TOKENS[token].decimals);
    const result = await purchaseTv({
      tokenSymbol: token,
      tokenAmount: tokenUnits,
      billerId: selectedBiller.id,
      localAmount: tvNumericLocal,
      subscriberAccountNumber: subscriberAccountNumber.trim(),
    });
    if (result) {
      setTvPurchaseResult(result);
      setTvPurchasedLabel({
        biller: selectedBiller.name,
        account: subscriberAccountNumber.trim(),
        localAmount: tvNumericLocal,
        localCode: selectedBiller.localTransactionCurrencyCode,
      });
      markFirstActionComplete();
      notify({
        category: "airtime",
        title: "TV bill payment submitted",
        message: `${formatLocalAmount(tvNumericLocal, selectedBiller.localTransactionCurrencyCode)} to ${selectedBiller.name} is confirmed on-chain and sent to the provider.`,
        href: "/topup",
      });
    }
  }

  const { status: tvReloadlyStatus, providerMessage: tvProviderMessage } = useReloadlyStatusPoll(
    tvPurchaseResult?.transactionId ?? null,
    tvPurchaseResult?.status ?? null,
    "tv"
  );

  const tvReceiptStatus: ReceiptStatus =
    tvReloadlyStatus === "SUCCESSFUL" ? "success" : tvReloadlyStatus === "FAILED" || tvReloadlyStatus === "REFUNDED" ? "failed" : "pending";

  useEffect(() => {
    if (!tvPurchaseResult) return;
    if (tvReceiptStatus === "success") {
      notify({
        category: "airtime",
        title: "TV bill paid",
        message: `${tvPurchasedLabel?.biller ?? "Your biller"} confirmed the payment.`,
        href: "/topup",
        receipt: tvPurchasedLabel
          ? {
              status: "success",
              title: "TV bill paid",
              subtitle: `${tvPurchasedLabel.biller} confirmed the payment.`,
              rows: [
                { label: "Biller", value: tvPurchasedLabel.biller },
                { label: "Account", value: maskAccountNumber(tvPurchasedLabel.account), mono: true },
                { label: "Amount", value: formatLocalAmount(tvPurchasedLabel.localAmount, tvPurchasedLabel.localCode) },
                ...(tvPurchaseResult.transactionId ? [{ label: "Reloadly transaction", value: tvPurchaseResult.transactionId, mono: true }] : []),
                { label: "Chain transaction", value: tvPurchaseResult.hash, mono: true },
              ],
            }
          : undefined,
      });
    } else if (tvReceiptStatus === "failed") {
      notify({
        category: "airtime",
        title: "TV bill payment failed",
        message: "The biller couldn't complete this payment after your payment was confirmed on-chain.",
        href: "/topup",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tvReceiptStatus]);

  function resetTv() {
    setTvPurchaseResult(null);
    setTvPurchasedLabel(null);
    setTvAmount(null);
  }

  // --- Electricity (same Utility Payments API as TV, different type=) ---
  const { billers: electricityBillers, loading: electricityBillersLoading, error: electricityBillersError } = useReloadlyElectricityBillers(country);
  // Always shown, same as TV — an empty/failed billers list for this
  // country is communicated inline (ElectricityBillerSelector's own empty
  // state), not by hiding the tab.

  const [selectedElectricityBiller, setSelectedElectricityBiller] = useState<ReloadlyBiller | null>(null);
  const [meterNumber, setMeterNumber] = useState("");
  const [electricityAmount, setElectricityAmount] = useState<number | null>(null); // local currency, not USD
  const { purchase: purchaseElectricity, busy: electricityBusy, error: electricityError, step: electricityStep } = useElectricityBillPurchase();
  const [electricityPurchaseResult, setElectricityPurchaseResult] = useState<ElectricityBillPurchaseResult | null>(null);
  const [electricityPurchasedLabel, setElectricityPurchasedLabel] = useState<{
    biller: string;
    account: string;
    localAmount: number;
    localCode: string | null | undefined;
  } | null>(null);

  useEffect(() => {
    setSelectedElectricityBiller(null);
    setMeterNumber("");
    setElectricityAmount(null);
  }, [country]);

  // Same reset-on-selection-change as Airtime/Data.
  useEffect(() => {
    setElectricityAmount(null);
  }, [selectedElectricityBiller?.id]);

  useEffect(() => {
    if (electricityError) {
      notify({ category: "airtime", title: "Electricity bill payment failed", message: electricityError, href: "/topup" });
    }
  }, [electricityError]);

  // Same useLocalAmount:true fix as TV above — electricityAmount is the
  // local-currency figure sent to Reloadly; the USD-equivalent below is
  // only for sizing the on-chain token charge.
  const electricityNumericLocal = electricityAmount ?? 0;
  const electricityRate = selectedElectricityBiller ? deriveLocalCurrencyToUsdRate(selectedElectricityBiller, rates.fiat) : null;
  const electricityRange = selectedElectricityBiller ? deriveBillerLocalRange(selectedElectricityBiller) : { min: null, max: null };
  const electricityInRange =
    electricityNumericLocal > 0 &&
    (electricityRange.min == null || electricityNumericLocal >= electricityRange.min) &&
    (electricityRange.max == null || electricityNumericLocal <= electricityRange.max);
  const electricityNumericUsd = electricityRate ? electricityNumericLocal / electricityRate : 0;
  // Same platform fee/label as Airtime/Data and TV — no separate
  // electricityFeeBps.
  const electricityFee = electricityNumericUsd * (feeBps / 10_000);
  const electricityTotalUsd = electricityNumericUsd + electricityFee;
  const electricityTotalTokenAmount = tokenPrice > 0 ? electricityTotalUsd / tokenPrice : 0;
  const electricityValid =
    !!selectedElectricityBiller &&
    !!electricityRate &&
    electricityInRange &&
    meterNumber.trim().length >= 4 &&
    electricityTotalTokenAmount <= (balances[token] ?? 0);

  async function handleElectricitySubmit() {
    if (!selectedElectricityBiller) return;
    const tokenUnits = parseUnits(electricityTotalTokenAmount.toFixed(TOKENS[token].decimals), TOKENS[token].decimals);
    const result = await purchaseElectricity({
      tokenSymbol: token,
      tokenAmount: tokenUnits,
      billerId: selectedElectricityBiller.id,
      localAmount: electricityNumericLocal,
      subscriberAccountNumber: meterNumber.trim(),
    });
    if (result) {
      setElectricityPurchaseResult(result);
      setElectricityPurchasedLabel({
        biller: selectedElectricityBiller.name,
        account: meterNumber.trim(),
        localAmount: electricityNumericLocal,
        localCode: selectedElectricityBiller.localTransactionCurrencyCode,
      });
      markFirstActionComplete();
      notify({
        category: "airtime",
        title: "Electricity bill payment submitted",
        message: `${formatLocalAmount(electricityNumericLocal, selectedElectricityBiller.localTransactionCurrencyCode)} to ${selectedElectricityBiller.name} is confirmed on-chain and sent to the provider.`,
        href: "/topup",
      });
    }
  }

  const { status: electricityReloadlyStatus, providerMessage: electricityProviderMessage } = useReloadlyStatusPoll(
    electricityPurchaseResult?.transactionId ?? null,
    electricityPurchaseResult?.status ?? null,
    "electricity"
  );

  const electricityReceiptStatus: ReceiptStatus =
    electricityReloadlyStatus === "SUCCESSFUL"
      ? "success"
      : electricityReloadlyStatus === "FAILED" || electricityReloadlyStatus === "REFUNDED"
        ? "failed"
        : "pending";

  useEffect(() => {
    if (!electricityPurchaseResult) return;
    if (electricityReceiptStatus === "success") {
      notify({
        category: "airtime",
        title: "Electricity bill paid",
        message: `${electricityPurchasedLabel?.biller ?? "Your biller"} confirmed the payment.`,
        href: "/topup",
        receipt: electricityPurchasedLabel
          ? {
              status: "success",
              title: "Electricity bill paid",
              subtitle: `${electricityPurchasedLabel.biller} confirmed the payment.`,
              rows: [
                { label: "Biller", value: electricityPurchasedLabel.biller },
                { label: "Meter / account", value: maskAccountNumber(electricityPurchasedLabel.account), mono: true },
                { label: "Amount", value: formatLocalAmount(electricityPurchasedLabel.localAmount, electricityPurchasedLabel.localCode) },
                ...(electricityPurchaseResult.transactionId
                  ? [{ label: "Reloadly transaction", value: electricityPurchaseResult.transactionId, mono: true }]
                  : []),
                { label: "Chain transaction", value: electricityPurchaseResult.hash, mono: true },
              ],
            }
          : undefined,
      });
    } else if (electricityReceiptStatus === "failed") {
      notify({
        category: "airtime",
        title: "Electricity bill payment failed",
        message: "The biller couldn't complete this payment after your payment was confirmed on-chain.",
        href: "/topup",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [electricityReceiptStatus]);

  function resetElectricity() {
    setElectricityPurchaseResult(null);
    setElectricityPurchasedLabel(null);
    setElectricityAmount(null);
  }

  if (purchaseResult && purchasedLabel) {
    const modeLabel = purchasedLabel.mode === "data" ? "Data" : "Airtime";
    return (
      <div className="mt-4">
        <ReceiptCard
          status={receiptStatus}
          title={
            receiptStatus === "pending"
              ? "Top-up submitted"
              : receiptStatus === "success"
                ? `${modeLabel} sent`
                : `${modeLabel} top-up failed`
          }
          subtitle={
            receiptStatus === "pending"
              ? `Waiting for ${purchasedLabel.operator} to credit the line.`
              : receiptStatus === "success"
                ? `${purchasedLabel.operator} confirmed delivery to ${purchasedLabel.phone}.`
                : undefined
          }
          rows={[
            { label: "Phone", value: purchasedLabel.phone, mono: true },
            { label: "Operator", value: purchasedLabel.operator },
            { label: purchasedLabel.mode === "data" ? "Package amount" : "Amount", value: `$${purchasedLabel.amount.toFixed(2)}` },
            ...(purchaseResult.transactionId
              ? [{ label: "Reloadly transaction", value: purchaseResult.transactionId, mono: true }]
              : []),
            { label: "Chain transaction", value: purchaseResult.hash, mono: true },
          ]}
          footerNote={
            receiptStatus === "failed"
              ? reloadlyStatus === "REFUNDED"
                ? "The provider refunded this top-up on their side. Your on-chain crypto payment isn't automatically reversed — contact support with the transaction details above to arrange your refund."
                : "Your on-chain crypto payment was already confirmed. Contact support with the transaction details above — a refund may be needed since the top-up didn't go through."
              : undefined
          }
          onDone={resetTopup}
          doneLabel="Send another top-up"
        />
      </div>
    );
  }

  if (tvPurchaseResult && tvPurchasedLabel) {
    return (
      <div className="mt-4">
        <ReceiptCard
          status={tvReceiptStatus}
          title={
            tvReceiptStatus === "pending"
              ? "TV bill payment submitted"
              : tvReceiptStatus === "success"
                ? "TV bill paid"
                : "TV bill payment failed"
          }
          subtitle={
            tvReceiptStatus === "pending"
              ? `Bill is processing — we'll update this once ${tvPurchasedLabel.biller} confirms.`
              : tvReceiptStatus === "success"
                ? `${tvPurchasedLabel.biller} confirmed the payment.`
                : undefined
          }
          rows={[
            { label: "Biller", value: tvPurchasedLabel.biller },
            { label: "Account", value: maskAccountNumber(tvPurchasedLabel.account), mono: true },
            { label: "Amount", value: formatLocalAmount(tvPurchasedLabel.localAmount, tvPurchasedLabel.localCode) },
            ...(tvPurchaseResult.transactionId
              ? [{ label: "Reloadly transaction", value: tvPurchaseResult.transactionId, mono: true }]
              : []),
            { label: "Chain transaction", value: tvPurchaseResult.hash, mono: true },
            ...(tvReceiptStatus === "failed" && tvProviderMessage
              ? [{ label: "Reloadly error", value: tvProviderMessage }]
              : []),
          ]}
          footerNote={
            tvReceiptStatus === "failed"
              ? "Your on-chain crypto payment was already confirmed. Contact support with the transaction details above — a refund may be needed since the payment didn't go through."
              : undefined
          }
          onDone={resetTv}
          doneLabel="Pay another bill"
        />
      </div>
    );
  }

  if (electricityPurchaseResult && electricityPurchasedLabel) {
    return (
      <div className="mt-4">
        <ReceiptCard
          status={electricityReceiptStatus}
          title={
            electricityReceiptStatus === "pending"
              ? "Electricity bill payment submitted"
              : electricityReceiptStatus === "success"
                ? "Electricity bill paid"
                : "Electricity bill payment failed"
          }
          subtitle={
            electricityReceiptStatus === "pending"
              ? `Bill is processing — we'll update this once ${electricityPurchasedLabel.biller} confirms.`
              : electricityReceiptStatus === "success"
                ? `${electricityPurchasedLabel.biller} confirmed the payment.`
                : undefined
          }
          rows={[
            { label: "Biller", value: electricityPurchasedLabel.biller },
            { label: "Meter / account", value: maskAccountNumber(electricityPurchasedLabel.account), mono: true },
            { label: "Amount", value: formatLocalAmount(electricityPurchasedLabel.localAmount, electricityPurchasedLabel.localCode) },
            ...(electricityPurchaseResult.transactionId
              ? [{ label: "Reloadly transaction", value: electricityPurchaseResult.transactionId, mono: true }]
              : []),
            { label: "Chain transaction", value: electricityPurchaseResult.hash, mono: true },
            ...(electricityReceiptStatus === "failed" && electricityProviderMessage
              ? [{ label: "Reloadly error", value: electricityProviderMessage }]
              : []),
          ]}
          footerNote={
            electricityReceiptStatus === "failed"
              ? "Your on-chain crypto payment was already confirmed. Contact support with the transaction details above — a refund may be needed since the payment didn't go through."
              : undefined
          }
          onDone={resetElectricity}
          doneLabel="Pay another bill"
        />
      </div>
    );
  }

  // Same card treatment as the Swap screen: no inset top-edge line.
  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  // Card 1 is "filled" once an operator (airtime/data) or biller (TV/electricity) is chosen; cards 2 and 3 wait for it.
  const stepOneDone =
    category === "tv" ? !!selectedBiller : category === "electricity" ? !!selectedElectricityBiller : !!selectedOperator;

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex flex-col gap-4">
        {/* Card 1 — What */}
        <div className={cardClass + " space-y-4"}>
          <div>
            <label className="text-xs text-ink-muted">Country</label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full mt-1 rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
            >
              {AIRTIME_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.label}
                </option>
              ))}
            </select>
          </div>

          <CategoryTabs value={category} onChange={handleCategoryChange} showTv showElectricity />

          {category === "tv" ? (
            <div>
              <label className="text-xs text-ink-muted mb-1.5 block">TV biller</label>
              <TvBillerSelector
                billers={billers}
                loading={billersLoading}
                error={billersError}
                selectedId={selectedBiller?.id ?? null}
                onSelect={setSelectedBiller}
              />
            </div>
          ) : category === "electricity" ? (
            <div>
              <label className="text-xs text-ink-muted mb-1.5 block">Electricity biller</label>
              <ElectricityBillerSelector
                billers={electricityBillers}
                loading={electricityBillersLoading}
                error={electricityBillersError}
                selectedId={selectedElectricityBiller?.id ?? null}
                onSelect={setSelectedElectricityBiller}
              />
            </div>
          ) : (
            <div>
              <label className="text-xs text-ink-muted mb-1.5 block">Network operator</label>
              <OperatorSelector
                operators={filteredOperators}
                loading={operatorsLoading}
                error={operatorsError}
                selectedId={selectedOperator?.id ?? null}
                onSelect={setSelectedOperator}
              />
            </div>
          )}
        </div>

        {/* Card 2 — Details (disabled until card 1 has an operator / biller) */}
        <fieldset
          disabled={!stepOneDone}
          aria-disabled={!stepOneDone}
          className={clsx(cardClass, "min-w-0 m-0 space-y-4 transition-opacity", !stepOneDone && "opacity-50 pointer-events-none")}
        >
          {category === "tv" ? (
            <>
              <div>
                <label className="text-xs text-ink-muted">Smartcard / IUC number</label>
                <input
                  value={subscriberAccountNumber}
                  onChange={(e) => setSubscriberAccountNumber(e.target.value)}
                  placeholder="1234567890"
                  className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
                />
              </div>

              <div>
                <label className="text-xs text-ink-muted mb-1.5 block">Amount</label>
                <BillAmountInput
                  key={selectedBiller?.id ?? "none"}
                  biller={selectedBiller}
                  rate={tvRate}
                  selectedAmount={tvAmount}
                  onSelect={setTvAmount}
                  token={token}
                  tokenPrice={tokenPrice}
                  feeBps={feeBps}
                />
              </div>
            </>
          ) : category === "electricity" ? (
            <>
              <div>
                <label className="text-xs text-ink-muted">Meter / account number</label>
                <input
                  value={meterNumber}
                  onChange={(e) => setMeterNumber(e.target.value)}
                  placeholder="1234567890"
                  className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
                />
              </div>

              <div>
                <label className="text-xs text-ink-muted mb-1.5 block">Amount</label>
                <BillAmountInput
                  key={selectedElectricityBiller?.id ?? "none"}
                  biller={selectedElectricityBiller}
                  rate={electricityRate}
                  selectedAmount={electricityAmount}
                  onSelect={setElectricityAmount}
                  token={token}
                  tokenPrice={tokenPrice}
                  feeBps={feeBps}
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="text-xs text-ink-muted">Phone number</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+234 801 234 5678"
                  className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
                />
                <RecentSuggestions values={recentPhones} onSelect={setPhone} />
              </div>

              <div>
                <label className="text-xs text-ink-muted mb-1.5 block">{mode === "data" ? "Data package" : "Amount"}</label>
                <PackageGrid
                  key={selectedOperator?.id ?? "none"}
                  operator={selectedOperator}
                  selectedAmount={amount}
                  onSelect={setAmount}
                  token={token}
                  tokenPrice={tokenPrice}
                  feeBps={feeBps}
                />
              </div>
            </>
          )}
        </fieldset>

        {/* Card 3 — Pay (disabled until card 1 has an operator / biller; the Buy button is outside) */}
        <fieldset
          disabled={!stepOneDone}
          aria-disabled={!stepOneDone}
          className={clsx(cardClass, "min-w-0 m-0 space-y-4 transition-opacity", !stepOneDone && "opacity-50 pointer-events-none")}
        >
          <div>
            <label className="text-xs text-ink-muted mb-1.5 block">Pay with</label>
            <div className="grid grid-cols-2 gap-2">
              {PAYABLE_TOKENS.map((t) => (
                <button
                  key={t}
                  onClick={() => setToken(t)}
                  className={clsx(
                    "rounded-xl py-2.5 text-sm font-semibold transition-colors flex items-center justify-center gap-1.5",
                    token === t ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-muted"
                  )}
                >
                  <TokenIcon symbol={t} size={16} />
                  {t}
                </button>
              ))}
            </div>
          </div>

          {category === "tv" ? (
            <div className="border-t border-black/10 dark:border-white/10 pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">Amount</span>
                <span className="stat-mono">{formatLocalAmount(tvNumericLocal, selectedBiller?.localTransactionCurrencyCode)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
                <span className="stat-mono">${tvFee.toFixed(2)}</span>
              </div>
              {tvInRange && (
                <>
                  {!!selectedBiller?.localTransactionFee && selectedBiller.localTransactionFee > 0 && (
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Provider fee</span>
                      <span className="stat-mono">
                        {formatLocalAmount(selectedBiller.localTransactionFee, selectedBiller.localTransactionCurrencyCode)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold border-t border-white/15 dark:border-white/5 pt-1.5">
                    <span>Total charged</span>
                    <span className="stat-mono">{formatTokenAmount(tvTotalTokenAmount, token)} {token}</span>
                  </div>
                </>
              )}
              <p className="text-xs text-ink-muted">Your {token} balance: {formatTokenAmount(balances[token] ?? 0, token)}</p>
            </div>
          ) : category === "electricity" ? (
            <div className="border-t border-black/10 dark:border-white/10 pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">Amount</span>
                <span className="stat-mono">{formatLocalAmount(electricityNumericLocal, selectedElectricityBiller?.localTransactionCurrencyCode)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
                <span className="stat-mono">${electricityFee.toFixed(2)}</span>
              </div>
              {electricityInRange && (
                <>
                  {!!selectedElectricityBiller?.localTransactionFee && selectedElectricityBiller.localTransactionFee > 0 && (
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Provider fee</span>
                      <span className="stat-mono">
                        {formatLocalAmount(selectedElectricityBiller.localTransactionFee, selectedElectricityBiller.localTransactionCurrencyCode)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold border-t border-white/15 dark:border-white/5 pt-1.5">
                    <span>Total charged</span>
                    <span className="stat-mono">{formatTokenAmount(electricityTotalTokenAmount, token)} {token}</span>
                  </div>
                </>
              )}
              <p className="text-xs text-ink-muted">Your {token} balance: {formatTokenAmount(balances[token] ?? 0, token)}</p>
            </div>
          ) : (
            <div className="border-t border-black/10 dark:border-white/10 pt-3 space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">{mode === "data" ? "Package amount" : "Top-up amount"}</span>
                <span className="stat-mono">${numericUsd.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
                <span className="stat-mono">${fee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold border-t border-white/15 dark:border-white/5 pt-1.5">
                <span>Total charged</span>
                <span className="stat-mono">{formatTokenAmount(totalTokenAmount, token)} {token}</span>
              </div>
              <p className="text-xs text-ink-muted">Your {token} balance: {formatTokenAmount(balances[token] ?? 0, token)}</p>
            </div>
          )}
        </fieldset>
      </div>

      {category === "tv" ? (
        <>
          {tvError && <p className="text-sm text-danger">{tvError}</p>}
          <button onClick={handleTvSubmit} disabled={!tvValid || tvBusy} className="btn-vlite-primary w-full">
            {tvBusy ? (tvStep === "paying" ? "Confirming payment…" : "Contacting provider…") : "Pay TV"}
          </button>
        </>
      ) : category === "electricity" ? (
        <>
          {electricityError && <p className="text-sm text-danger">{electricityError}</p>}
          <button onClick={handleElectricitySubmit} disabled={!electricityValid || electricityBusy} className="btn-vlite-primary w-full">
            {electricityBusy
              ? electricityStep === "paying"
                ? "Confirming payment…"
                : "Contacting provider…"
              : "Pay electricity"}
          </button>
        </>
      ) : (
        <>
          {error && <p className="text-sm text-danger">{error}</p>}
          <button onClick={handleSubmit} disabled={!valid || busy} className="btn-vlite-primary w-full">
            {busy ? (step === "paying" ? "Confirming payment…" : "Contacting provider…") : mode === "data" ? "Buy data" : "Buy airtime"}
          </button>
        </>
      )}

      <p className="text-[11px] text-ink-muted text-center px-6">
        Sandbox mode — no real airtime, data, TV, or electricity bill payments are delivered on Arc Testnet.
      </p>
    </div>
  );
}
