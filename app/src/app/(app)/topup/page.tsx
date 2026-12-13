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
  const [mode, setMode] = useState<"AIRTIME" | "DATA">("AIRTIME");
  const [operator, setOperator] = useState<ReloadlyOperator | null>(null);
  const [phone, setPhone] = useState("");
  const [amountLocal, setAmountLocal] = useState("");
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [packageId, setPackageId] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [result, setResult] = useState<AirtimePurchaseResult | null>(null);

  const { operators, loading: operatorsLoading, error: operatorsError } = useReloadlyOperators(country);
  const filteredOperators = useMemo(
    () => operators.filter((o) => (mode === "AIRTIME" ? true : o.data === true)),
    [operators, mode]
  );

  useEffect(() => {
    setOperator(null);
    setPackageId(null);
  }, [country, mode]);

  const numericLocal = Number(amountLocal) || 0;
  // Rough conversion via USD rates; exact charge is computed server-side.
  const usdApprox = numericLocal / (rates.fiat[country] || rates.fiat.NGN || 1500);
  const fee = usdApprox * (feeBps / 10_000);
  const totalUsd = usdApprox + fee;
  const totalToken = totalUsd; // USDC ~1:1
  const balance = balances[token] ?? 0;
  const valid =
    !!operator &&
    phone.replace(/\D/g, "").length >= 8 &&
    (mode === "AIRTIME" ? numericLocal > 0 : !!packageId) &&
    totalToken <= balance;

  async function handleSubmit() {
    if (!valid || !operator) return;
    const res = await purchase({
      operatorId: operator.id,
      phone: phone.trim(),
      amount: mode === "AIRTIME" ? numericLocal : undefined,
      packageId: mode === "DATA" ? packageId ?? undefined : undefined,
      token,
      country,
    });
    if (res) {
      setResult(res);
      markFirstActionComplete();
      if (address) addRecentPhone("topup-phone", address, phone.trim());
      notify({
        category: "send",
        title: mode === "DATA" ? "Data top-up submitted" : "Airtime top-up submitted",
        message: `${operator.name} · ${phone.trim()}`,
        href: "/topup",
      });
    }
  }

  function resetTopup() {
    setResult(null);
    setAmountLocal("");
    setPhone("");
    setPackageId(null);
    setReviewOpen(false);
  }

  if (result) {
    return (
      <div className="space-y-4 animate-slide-up">
        <ReceiptCard
          status="success"
          title="Top-up submitted"
          rows={[
            { label: "Operator", value: operator?.name ?? "" },
            { label: "Phone", value: phone },
            { label: "Status", value: "Processing" },
          ]}
          explorerUrl={result.hash ? `https://testnet.arcscan.app/tx/${result.hash}` : undefined}
          explorerLabel="View on Arc Explorer"
          onDone={resetTopup}
          doneLabel="Send another top-up"
        />
        <p className="text-[11px] text-ink-muted text-center px-4">
          Sandbox mode: no real airtime or data is delivered.
        </p>
      </div>
    );
  }

  // Same portfolio-wash glass as Send / Swap / Deposit / Move.
  const cardClass = "sheet-card";

  const stepOneDone = !!operator;

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex flex-col gap-4">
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
              selectedId={operator?.id ?? null}
              onSelect={setOperator}
            />
          </div>
        </div>

        <fieldset
          disabled={!stepOneDone}
          aria-disabled={!stepOneDone}
          className={clsx(cardClass, "min-w-0 m-0 space-y-4 transition-opacity", !stepOneDone && "opacity-50 pointer-events-none")}
        >
          <div>
            <label className="text-xs text-ink-muted">Phone number</label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+234 801 234 5678"
              className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
            />
            <RecentSuggestions items={recentPhones} onPick={setPhone} />
          </div>
          {mode === "DATA" && operator && (
            <PackageGrid operatorId={operator.id} selectedId={packageId} onSelect={setPackageId} />
          )}
          {mode === "AIRTIME" && (
            <div>
              <label className="text-xs text-ink-muted">Amount (local currency)</label>
              <input
                type="number"
                inputMode="decimal"
                value={amountLocal}
                onChange={(e) => setAmountLocal(e.target.value)}
                placeholder="1000"
                className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
              />
            </div>
          )}
        </fieldset>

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
          {numericLocal > 0 && (
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between">
                <span className="text-ink-muted">Approx. USD</span>
                <span className="stat-mono">${usdApprox.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Fee ({(feeBps / 100).toFixed(2)}%)</span>
                <span className="stat-mono">${fee.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Total charged</span>
                <span className="stat-mono">{formatTokenAmount(totalToken, token)} {token}</span>
              </div>
              <p className="text-xs text-ink-muted stat-mono">Balance: {formatTokenAmount(balance, token)}</p>
            </div>
          )}
        </fieldset>
      </div>

      <ErrorNotice message={error} />
      <button onClick={() => setReviewOpen(true)} disabled={!valid || busy} className="btn-vlite-primary w-full">
        Review
      </button>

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
            <p className="text-xs text-ink-muted">{mode === "DATA" ? "You're buying data" : "You're buying airtime"}</p>
            <p className="stat-mono text-4xl font-bold tracking-[-0.03em]">{amountLocal || "—"}</p>
          </div>
          <div className="sheet-card space-y-2 text-sm">
            {[
              { label: "Operator", value: operator?.name ?? "" },
              { label: "Phone", value: phone },
              { label: "Fee", value: `$${fee.toFixed(2)} (${(feeBps / 100).toFixed(2)}%)` },
              { label: "Total charged", value: `${formatTokenAmount(totalToken, token)} ${token}` },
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
