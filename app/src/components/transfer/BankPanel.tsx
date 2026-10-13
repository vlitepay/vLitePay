"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import clsx from "clsx";
import Image from "next/image";
import { Info, Loader2, X } from "lucide-react";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useProfileStore } from "@/store/useProfileStore";
import { NG_BANKS } from "@/lib/nigerianBanks";
import { formatTokenAmount } from "@/lib/utils";
import { BankChainsSection } from "@/components/transfer/BankChainsSection";
import { ReceiptCard } from "@/components/ReceiptCard";
import { useBankCashout, type BankCashoutResult } from "@/hooks/useBankCashout";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

type BankConfig = { feeBps: number; live: boolean };

const inputClass =
  "w-full rounded-xl px-3 py-2 bg-white/60 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan";

/**
 * Bank screen — NGN only, Arc USDC, no chain picker.
 *
 * Pick a saved bank account (its code was stored behind the form when it was saved), enter the NGN amount, and the
 * screen shows the USDC needed (existing rate + BANK_FEE_BPS). "Withdraw to bank" is the confirm: it runs
 * useBankCashout — USDC from the user's Arc wallet to the treasury, then the backend verifies that credit on-chain and
 * only then calls Nomba. The button stays off, and the panel says cash-out is not live, until the backend reports
 * the Nomba credentials are set (GET /bank/config -> live). The receipt appears only after Nomba accepted the payout.
 *
 * Fee comes from the backend's BANK_FEE_BPS (default 25); it is off-chain and not the Send fee. Rate is the app's
 * existing useExchangeRates (NGN per USD x USDC price); when it is only the static fallback, no quote is shown.
 */
export function BankPanel() {
  const { address, connector } = useAccount();

  // Arc = the cash-out card below (default). Other chains = the Circle wallets' per-chain rows. Only Circle sessions
  // have those wallets, so everyone else just sees the Arc card with no switch.
  const isCircle = connector?.id === "circle-email";
  const [view, setView] = useState<"arc" | "chains">("arc");
  const activeView = isCircle ? view : "arc";
  const { balances } = useTokenBalances();
  const { rates } = useExchangeRates();

  const profile = useProfileStore((s) => s.getProfile(address));
  const addBankAccount = useProfileStore((s) => s.addBankAccount);
  const removeBankAccount = useProfileStore((s) => s.removeBankAccount);
  const rows = profile.bankAccounts.filter((b) => b.currency === "NGN");

  const [config, setConfig] = useState<BankConfig | null>(null);

  const { cashout, busy: cashingOut, error: cashoutError, step: cashoutStep } = useBankCashout();
  const [payout, setPayout] = useState<{
    result: BankCashoutResult;
    ngn: number;
    bankName: string;
    accountName: string;
    accountNumber: string;
  } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const [ngnAmount, setNgnAmount] = useState("");

  // Fee for the quote, and whether the backend has the Nomba credentials (live).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/bank/config`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        setConfig(res.ok && typeof data?.feeBps === "number" ? { feeBps: data.feeBps, live: data?.live === true } : null);
      } catch {
        if (!cancelled) setConfig(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedRow = rows.find((r) => r.id === selectedId) ?? rows[0] ?? null;

  // Save only writes to the profile — it never calls a bank.
  function handleSave() {
    if (!address) return;
    const bank = NG_BANKS.find((b) => b.code === bankCode);
    const number = accountNumber.trim();
    const name = accountName.trim();
    if (!bank) return setFormError("Choose a bank.");
    if (!/^\d{10}$/.test(number)) return setFormError("Account number must be 10 digits.");
    if (!name) return setFormError("Enter the account name.");

    const exists = rows.some((r) => r.bankCode === bank.code && r.accountNumber === number);
    if (!exists) {
      const id = `${Date.now()}`;
      addBankAccount(address, { id, currency: "NGN", bankName: bank.name, bankCode: bank.code, accountName: name, accountNumber: number });
      setSelectedId(id);
    }
    setBankCode("");
    setAccountNumber("");
    setAccountName("");
    setFormError(null);
    setShowForm(false);
  }

  // --- Quote (display only) ---
  const ngnPerUsdc = (rates.fiat.NGN ?? 0) * (rates.crypto.USDC ?? 0);
  const rateUsable = rates.fiatSource !== "fallback" && Number.isFinite(ngnPerUsdc) && ngnPerUsdc > 0;
  const ngn = Number(ngnAmount) || 0;
  const feeBps = config?.feeBps;

  let quote: { net: number; gross: number } | null = null;
  if (ngn > 0 && rateUsable && feeBps !== undefined) {
    const net = ngn / ngnPerUsdc;
    // gross = net + (net * bps / 10000); rounded UP to 6dp so it never understates what leaves the wallet.
    const gross = Math.ceil((net + (net * feeBps) / 10000) * 1e6) / 1e6;
    quote = { net, gross };
  }
  const usdcBalance = balances.USDC ?? 0;
  const insufficient = quote !== null && quote.gross > usdcBalance;

  const live = config?.live === true;
  // The crypto leg must be a real price too — the server refuses a payout without both legs.
  const canWithdraw =
    live && !!address && !!selectedRow && quote !== null && !insufficient && rates.cryptoSource !== "fallback" && !cashingOut;

  async function handleWithdraw() {
    if (!canWithdraw || !address || !selectedRow || !quote) return;
    setLocalError(null);
    if (!selectedRow.bankCode) {
      setLocalError("This saved account has no bank selected. Remove it and add it again, choosing the bank from the list.");
      return;
    }
    const result = await cashout({
      ngnAmount: ngn,
      displayedGrossUsdc: quote.gross,
      bankCode: selectedRow.bankCode,
      bankName: selectedRow.bankName,
      accountNumber: selectedRow.accountNumber,
      accountName: selectedRow.accountName,
      wallet: address,
    });
    if (result) {
      setPayout({
        result,
        ngn,
        bankName: selectedRow.bankName,
        accountName: selectedRow.accountName,
        accountNumber: selectedRow.accountNumber,
      });
    }
  }

  // Receipt — only after the backend returned Nomba's answer. NGN amount, bank, status, tx hash. No fee line.
  if (payout) {
    const { result, ngn: paidNgn, bankName, accountName, accountNumber } = payout;
    const nombaStatus = (result.nomba as any)?.data?.status;
    return (
      <ReceiptCard
        status={result.status}
        title={result.status === "success" ? "Paid to your bank" : "Payout processing"}
        subtitle={result.status === "pending" ? "Nomba accepted the payout and hasn't marked it complete yet." : undefined}
        rows={[
          { label: "You received", value: `₦${paidNgn.toLocaleString("en-US", { maximumFractionDigits: 2 })}` },
          { label: "To", value: accountName },
          { label: "Bank", value: `${bankName} ····${accountNumber.slice(-4)}` },
          { label: "Status", value: typeof nombaStatus === "string" ? nombaStatus : result.status === "success" ? "Success" : "Pending" },
          { label: "Transaction", value: result.hash, mono: true },
          { label: "Reference", value: result.reference, mono: true },
        ]}
        explorerUrl={`https://testnet.arcscan.app/tx/${result.hash}`}
        explorerLabel="View on Arc Explorer"
        onDone={() => {
          setPayout(null);
          setNgnAmount("");
        }}
        doneLabel="Done"
      />
    );
  }

  // Same card treatment and gap as the Swap screen: no inset top-edge line.
  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  return (
    <div className="space-y-4">
      {isCircle && (
        <div className="flex justify-end">
          <div className="glass-panel-flush rounded-full p-1 flex" role="tablist" aria-label="Bank view">
            {(
              [
                ["arc", "Arc"],
                ["chains", "Other chains"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeView === key}
                onClick={() => setView(key)}
                className={clsx(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors flex items-center gap-1.5",
                  activeView === key ? "bg-vlite-navy-light text-white" : "text-ink-muted"
                )}
              >
                {key === "arc" && <Image src="/chains/arc.svg" alt="" width={14} height={14} className="object-contain" />}
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeView === "arc" ? (
      <>
      <div className="flex flex-col gap-4">
      {/* Card 1 — Bank account */}
      <div className={clsx(cardClass, "space-y-4")}>
      {!live && (
        <div className="text-sm flex gap-2 items-start">
          <Info size={16} className="shrink-0 mt-0.5 text-ink-muted" />
          <p className="text-ink-muted">Bank cash-out is not live yet.</p>
        </div>
      )}

      {!address && (
        <div className="text-sm flex gap-2 items-start">
          <Info size={16} className="shrink-0 mt-0.5 text-ink-muted" />
          <p className="text-ink-muted">Connect a wallet to use Bank.</p>
        </div>
      )}

      {/* Saved bank rows */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs text-ink-muted">Bank account</label>
          <button
            onClick={() => {
              setShowForm((v) => !v);
              setFormError(null);
            }}
            disabled={!address}
            className="text-xs font-medium text-vlite-purple dark:text-vlite-cyan disabled:opacity-50"
          >
            {showForm ? "Cancel" : "+ Add"}
          </button>
        </div>

        {rows.length === 0 && !showForm && (
          <div className="rounded-2xl bg-white/40 dark:bg-white/5 p-4 text-sm text-ink-muted text-center">No saved bank account yet.</div>
        )}

        {rows.map((r) => {
          const active = selectedRow !== null && r.id === selectedRow.id;
          return (
            <div
              key={r.id}
              className={clsx(
                "w-full rounded-xl px-3 py-2.5 flex items-start justify-between gap-2 transition-colors",
                active ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-light dark:text-ink-dark"
              )}
            >
              <button onClick={() => setSelectedId(r.id)} className="text-left min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{r.bankName}</p>
                <p className={clsx("text-xs stat-mono truncate", active ? "opacity-90" : "text-ink-muted")}>
                  {r.accountName} — {r.accountNumber}
                </p>
              </button>
              <button onClick={() => address && removeBankAccount(address, r.id)} aria-label="Remove bank account" className="shrink-0 p-1">
                <X size={13} className={active ? "opacity-80" : "text-ink-muted hover:text-danger"} />
              </button>
            </div>
          );
        })}

        {showForm && (
          <div className="space-y-2 rounded-xl bg-white/40 dark:bg-white/5 p-3">
            <select value={bankCode} onChange={(e) => setBankCode(e.target.value)} className={inputClass} aria-label="Bank">
              <option value="" disabled>
                Select bank
              </option>
              {NG_BANKS.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
            <input
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
              inputMode="numeric"
              placeholder="Account number (10 digits)"
              className={clsx(inputClass, "stat-mono")}
            />
            <input
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              placeholder="Account name"
              autoComplete="off"
              className={inputClass}
            />
            {formError && <p className="text-sm text-danger">{formError}</p>}
            <button onClick={handleSave} disabled={!address} className="btn-vlite-primary w-full !py-2 text-sm">
              Save
            </button>
          </div>
        )}
      </div>

      </div>

      {/* Card 2 — Amount */}
      <div className={clsx(cardClass, "space-y-4")}>
      <div>
        <label className="text-xs text-ink-muted mb-1.5 block">Amount to receive (NGN)</label>
        <input
          type="number"
          value={ngnAmount}
          onChange={(e) => setNgnAmount(e.target.value)}
          placeholder="0.00"
          className="w-full stat-mono text-3xl font-bold bg-transparent outline-none border-b-2 border-white/20 dark:border-white/10 focus:border-vlite-cyan pb-2"
        />
        <p className="text-xs text-ink-muted mt-1.5 stat-mono">
          Pay with USDC · Balance: {formatTokenAmount(usdcBalance, "USDC")} USDC
        </p>
      </div>

      <div className="border-t border-black/10 dark:border-white/10 pt-3 space-y-1.5 text-sm">
        <div className="flex justify-between">
          <span className="text-ink-muted">Rate</span>
          <span className="stat-mono">{rateUsable ? `1 USDC ≈ ${ngnPerUsdc.toLocaleString("en-US", { maximumFractionDigits: 0 })} NGN` : "—"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink-muted">Fee</span>
          <span className="stat-mono">{feeBps !== undefined ? `${(feeBps / 100).toFixed(2)}%` : "—"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink-muted">You receive</span>
          <span className="stat-mono font-semibold">{quote ? `₦${ngn.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : "—"}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-ink-muted">USDC leaves wallet</span>
          <span className="stat-mono font-semibold">
            {quote ? `${quote.gross.toLocaleString("en-US", { maximumFractionDigits: 6 })} USDC` : "—"}
          </span>
        </div>
        {!rateUsable && ngn > 0 && <p className="text-[11px] text-ink-muted pt-1">Live NGN rate unavailable right now, so no quote is shown.</p>}
        {insufficient && <p className="text-[11px] text-danger pt-1">Not enough USDC for this amount.</p>}
      </div>
      </div>
      </div>

      {(cashoutError || localError) && <p className="text-sm text-danger">{cashoutError || localError}</p>}

      <button onClick={handleWithdraw} disabled={!canWithdraw} className="btn-vlite-primary w-full">
        {cashingOut ? (
          <>
            <Loader2 size={16} className="animate-spin" />
            {cashoutStep === "paying" ? "Sending USDC…" : cashoutStep === "confirming" ? "Confirming payout…" : "Getting quote…"}
          </>
        ) : (
          "Withdraw to bank"
        )}
      </button>

      </>
      ) : (
        <BankChainsSection bankFeeBps={config?.feeBps} />
      )}
    </div>
  );
}
