"use client";

import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { useEffect, useMemo, useState } from "react";
import { parseUnits } from "viem";
import { useAccount } from "wagmi";
import clsx from "clsx";
import { AIRTIME_COUNTRIES, TOKENS, TokenSymbol } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useAirtimeFee } from "@/hooks/useAirtimeFee";
import { useAirtimePurchase, AirtimePurchaseResult } from "@/hooks/useAirtimePurchase";
import { useReloadlyStatusPoll } from "@/hooks/useReloadlyStatus";
import { useReloadlyOperators } from "@/hooks/useReloadlyOperators";
import { ReloadlyOperator } from "@/lib/types/reloadly";
import { CategoryTabs } from "@/components/airtime/CategoryTabs";
import { OperatorSelector } from "@/components/airtime/OperatorSelector";
import { PackageGrid } from "@/components/airtime/PackageGrid";
import { TokenIcon } from "@/components/TokenIcon";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { ReceiptCard, ReceiptStatus } from "@/components/ReceiptCard";
import { RecentSuggestions } from "@/components/shared/RecentSuggestions";
import { useRecentHistoryStore } from "@/store/useRecentHistoryStore";
import { notify } from "@/lib/notify";
import { useVLiteStore } from "@/store/useVLiteStore";

const PAYABLE_TOKENS: TokenSymbol[] = ["USDC", "EURC"];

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
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedOperator, setSelectedOperator] = useState<ReloadlyOperator | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [purchaseResult, setPurchaseResult] = useState<AirtimePurchaseResult | null>(null);
  const [purchasedLabel, setPurchasedLabel] = useState<{ phone: string; operator: string; mode: "airtime" | "data"; amount: number } | null>(null);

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
  const totalTokenAmount = tokenPrice > 0 ? totalUsd / tokenPrice : totalUsd;
  const balance = balances[token] ?? 0;
  const valid =
    !!selectedOperator &&
    phone.trim().length >= 8 &&
    numericUsd > 0 &&
    totalTokenAmount <= balance;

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
    reloadlyStatus === "SUCCESSFUL" || reloadlyStatus === "SUCCESS"
      ? "success"
      : reloadlyStatus === "FAILED" || reloadlyStatus === "REFUNDED"
        ? "failed"
        : "pending";

  function resetTopup() {
    setPurchaseResult(null);
    setPurchasedLabel(null);
    setAmount(null);
    setPhone("");
    setReviewOpen(false);
  }

  if (purchaseResult && purchasedLabel) {
    return (
      <div className="space-y-4 animate-slide-up">
        <ReceiptCard
          status={receiptStatus === "failed" ? "error" : receiptStatus === "success" ? "success" : "pending"}
          title={
            receiptStatus === "success"
              ? "Top-up complete"
              : receiptStatus === "failed"
                ? "Top-up failed"
                : "Top-up processing"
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
                ? "The provider refunded this top-up on their side. Your on-chain crypto payment isn't automatically reversed. Contact support with the transaction details above to arrange your refund."
                : "Your on-chain crypto payment was already confirmed. Contact support with the transaction details above. A refund may be needed since the top-up didn't go through."
              : undefined
          }
          explorerUrl={purchaseResult.hash ? `https://testnet.arcscan.app/tx/${purchaseResult.hash}` : undefined}
          explorerLabel="View on Arc Explorer"
          onDone={resetTopup}
          doneLabel="Send another top-up"
        />
      </div>
    );
  }

  // Same portfolio-wash glass as Send / Swap / Deposit / Move.
  const cardClass = "sheet-card";

  // Card 1 is "filled" once an operator is chosen; cards 2 and 3 wait for it.
  const stepOneDone = !!selectedOperator;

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

          <CategoryTabs value={mode} onChange={setMode} />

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
        </div>

        {/* Card 2 — Details (disabled until card 1 has an operator) */}
        <fieldset
          disabled={!stepOneDone}
          aria-disabled={!stepOneDone}
          className={clsx(cardClass, "min-w-0 m-0 space-y-4 transition-opacity", !stepOneDone && "opacity-50 pointer-events-none")}
        >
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

              {mode === "data" && selectedOperator && (
                <div>
                  <label className="text-xs text-ink-muted mb-1.5 block">Data package</label>
                  <PackageGrid
                    operatorId={selectedOperator.id}
                    selectedId={amount}
                    onSelect={(id, priceUsd) => {
                      setAmount(priceUsd ?? null);
                    }}
                  />
                </div>
              )}

              {mode === "airtime" && (
                <div>
                  <label className="text-xs text-ink-muted">Amount (USD)</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    value={amount ?? ""}
                    onChange={(e) => setAmount(e.target.value === "" ? null : Number(e.target.value))}
                    placeholder="1.00"
                    className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
                  />
                </div>
              )}
            </>
        </fieldset>

        {/* Card 3 — Pay with */}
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
                    type="button"
                    onClick={() => setToken(t)}
                    className={clsx(
                      "rounded-xl py-2.5 text-sm font-semibold transition-colors flex items-center justify-center gap-1.5",
                      token === t ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-muted"
                    )}
                  >
                    <TokenIcon symbol={t} size={18} />
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {numericUsd > 0 && (
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
                  <span className="stat-mono">${fee.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Total charged</span>
                  <span className="stat-mono">{formatTokenAmount(totalTokenAmount, token)} {token}</span>
                </div>
                <p className="text-xs text-ink-muted stat-mono">Balance: {formatTokenAmount(balance, token)}</p>
              </div>
            )}
        </fieldset>
      </div>

        <>
          <ErrorNotice message={error} />
          <button onClick={() => setReviewOpen(true)} disabled={!valid || busy} className="btn-vlite-primary w-full">
            Review
          </button>
        </>

        <HomeActionSheet
          open={reviewOpen}
          title="Review and confirm"
          onClose={() => !busy && setReviewOpen(false)}
          sheetClassName="flex flex-col max-h-[85dvh]"
          bodyClassName="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          footer={
            <div className="grid grid-cols-3 gap-3">
              <button type="button" onClick={() => setReviewOpen(false)} disabled={busy} className="btn-vlite-secondary min-h-[48px] disabled:opacity-50">
                Back
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleSubmit();
                  setReviewOpen(false);
                }}
                disabled={!valid || busy}
                className="btn-vlite-primary col-span-2 min-h-[48px]"
              >
                {busy ? (step === "paying" ? "Confirming payment…" : "Contacting provider…") : "Confirm and pay"}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="sheet-card text-center space-y-1">
              <p className="text-xs text-ink-muted">{mode === "data" ? "You're buying data" : "You're buying airtime"}</p>
              <p className="stat-mono text-4xl font-bold tracking-[-0.03em]">${numericUsd.toFixed(2)}</p>
            </div>
            <div className="sheet-card space-y-2 text-sm">
              {[
                { label: "Operator", value: selectedOperator?.name ?? "" },
                { label: "Phone", value: phone },
                { label: "Fee", value: `$${fee.toFixed(2)} (${(feeBps / 100).toFixed(2)}%)` },
                { label: "Total charged", value: `${formatTokenAmount(totalTokenAmount, token)} ${token}` },
              ].map((r) => (
                <div key={r.label} className="flex justify-between gap-4">
                  <span className="text-ink-muted">{r.label}</span>
                  <span className="stat-mono text-right font-medium break-all">{r.value}</span>
                </div>
              ))}
            </div>
          </div>
        </HomeActionSheet>

      <p className="text-[11px] text-ink-muted text-center px-4">
        Sandbox mode: no real airtime or data is delivered.
      </p>
    </div>
  );
}
