"use client";

import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { useState, useEffect, useMemo } from "react";
import clsx from "clsx";
import { useAccount } from "wagmi";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useTopupOperators, useTopupProducts, useTopupPurchase } from "@/hooks/useTopup";
import { AIRTIME_COUNTRIES, TOKENS, TokenSymbol } from "@/lib/constants";
import { formatTokenAmount } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { ReceiptCard } from "@/components/ReceiptCard";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { TokenIcon } from "@/components/TokenIcon";
import { OperatorSelector } from "@/components/topup/OperatorSelector";
import { CategoryTabs } from "@/components/topup/CategoryTabs";
import { ProductList } from "@/components/topup/ProductList";

export default function TopupPage() {
  const { address } = useAccount();
  const { balances } = useTokenBalances();
  const [country, setCountry] = useState("NG");
  const [mode, setMode] = useState<"airtime" | "data">("airtime");
  const [selectedOperator, setSelectedOperator] = useState<{ id: number; name: string } | null>(null);
  const [phone, setPhone] = useState("");
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [usdAmount, setUsdAmount] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [receipt, setReceipt] = useState<{
    operator: string;
    phone: string;
    amountUsd: number;
    token: TokenSymbol;
    totalToken: number;
    hash?: string;
  } | null>(null);

  const { operators, loading: operatorsLoading, error: operatorsError } = useTopupOperators(country);
  const filteredOperators = useMemo(
    () => operators.filter((o) => (mode === "airtime" ? o.supportsAirtime : o.supportsData)),
    [operators, mode]
  );

  const { products, loading: productsLoading } = useTopupProducts(
    selectedOperator?.id ?? null,
    mode === "data"
  );

  const { purchase, busy, error, step, reset: resetPurchase } = useTopupPurchase();

  useEffect(() => {
    setSelectedOperator(null);
    setSelectedProduct(null);
  }, [country, mode]);

  const numericUsd = Number(usdAmount) || 0;
  const feeBps = 100; // 1% platform fee — matches prior top-up config
  const fee = numericUsd * (feeBps / 10_000);
  const totalUsd = numericUsd + fee;
  // Token amount at ~1:1 for USDC; EURC/cirBTC use balance display only for now
  const totalTokenAmount = totalUsd;
  const balance = balances[token] ?? 0;
  const valid =
    !!selectedOperator &&
    phone.trim().length >= 8 &&
    numericUsd > 0 &&
    totalTokenAmount <= balance &&
    (mode === "airtime" || !!selectedProduct);

  async function handleSubmit() {
    if (!valid || !selectedOperator) return;
    const result = await purchase({
      operatorId: selectedOperator.id,
      phone: phone.trim(),
      amountUsd: numericUsd,
      token,
      productId: mode === "data" ? selectedProduct : undefined,
    });
    if (result) {
      setReceipt({
        operator: selectedOperator.name,
        phone: phone.trim(),
        amountUsd: numericUsd,
        token,
        totalToken: totalTokenAmount,
        hash: result.hash,
      });
      notify({
        category: "send",
        title: mode === "data" ? "Data top-up sent" : "Airtime top-up sent",
        message: `$${numericUsd.toFixed(2)} to ${phone.trim()} (${selectedOperator.name}).`,
        href: "/topup",
        receipt: {
          status: "success",
          title: "Top-up sent!",
          rows: [
            { label: "Operator", value: selectedOperator.name },
            { label: "Phone", value: phone.trim() },
            { label: "Amount", value: `$${numericUsd.toFixed(2)}` },
            { label: "Paid with", value: `${formatTokenAmount(totalTokenAmount, token)} ${token}` },
          ],
          explorerUrl: result.hash ? `https://testnet.arcscan.app/tx/${result.hash}` : undefined,
          explorerLabel: "View on Arc Explorer",
          shareTitle: "vLitePay top-up",
          shareText: `Topped up $${numericUsd.toFixed(2)} on ${selectedOperator.name} via vLitePay`,
          shareUrl: result.hash ? `https://testnet.arcscan.app/tx/${result.hash}` : undefined,
        },
      });
      resetPurchase();
    }
  }

  function resetTopup() {
    setReceipt(null);
    setUsdAmount("");
    setPhone("");
    setSelectedProduct(null);
    setReviewOpen(false);
  }

  if (receipt) {
    return (
      <div className="space-y-4 animate-slide-up">
        <ReceiptCard
          status="success"
          title="Top-up sent!"
          rows={[
            { label: "Operator", value: receipt.operator },
            { label: "Phone", value: receipt.phone },
            { label: "Amount", value: `$${receipt.amountUsd.toFixed(2)}` },
            { label: "Paid with", value: `${formatTokenAmount(receipt.totalToken, receipt.token)} ${receipt.token}` },
            ...(receipt.hash
              ? [{ label: "Transaction", value: receipt.hash, mono: true as const }]
              : []),
          ]}
          explorerUrl={receipt.hash ? `https://testnet.arcscan.app/tx/${receipt.hash}` : undefined}
          explorerLabel="View on Arc Explorer"
          shareTitle="vLitePay top-up"
          shareText={`Topped up $${receipt.amountUsd.toFixed(2)} on ${receipt.operator} via vLitePay`}
          shareUrl={receipt.hash ? `https://testnet.arcscan.app/tx/${receipt.hash}` : undefined}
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
              </div>

              {mode === "data" && (
                <div>
                  <label className="text-xs text-ink-muted mb-1.5 block">Data package</label>
                  <ProductList
                    products={products}
                    loading={productsLoading}
                    selectedId={selectedProduct}
                    onSelect={(id, price) => {
                      setSelectedProduct(id);
                      if (price) setUsdAmount(String(price));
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
                    value={usdAmount}
                    onChange={(e) => setUsdAmount(e.target.value)}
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
              <div className="grid grid-cols-3 gap-2">
                {(Object.keys(TOKENS) as TokenSymbol[]).map((t) => (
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
                <p className="text-xs text-ink-muted stat-mono">Balance: {formatTokenAmount(balances[token] ?? 0, token)}</p>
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
    </div>
  );
}
