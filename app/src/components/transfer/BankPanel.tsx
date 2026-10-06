"use client";

import { useEffect, useState } from "react";
import { useAccount } from "wagmi";
import clsx from "clsx";
import { Info, Landmark, Loader2, X } from "lucide-react";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { useBankStore, type BankRow } from "@/store/useBankStore";
import { formatTokenAmount } from "@/lib/utils";
import { useBankCashout, type BankCashoutResult } from "@/hooks/useBankCashout";
import { useTreasuryAddress } from "@/hooks/useTreasuryAddress";
import { ReceiptCard } from "@/components/ReceiptCard";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";
const EMPTY_ROWS: BankRow[] = [];

type BankConfig = { feeBps: number; live: boolean };

const inputClass =
  "w-full rounded-xl px-3 py-2 bg-white/60 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan";

/**
 * Bank cash-out v1 — NGN only, Arc USDC, no chain picker.
 *
 * "Withdraw to bank" is enabled only when the backend reports the provider
 * keys are set (GET /bank/config -> live) AND a saved bank account, a
 * usable quote and enough USDC are all in place. Tapping it runs
 * useBankCashout: USDC -> the vLitePay treasury, then the backend verifies
 * that credit on-chain and only then calls the payout provider. A receipt
 * appears only for a payout the provider actually confirmed; a payout that
 * is merely accepted stays "pending" until the provider says otherwise.
 *
 * Fee comes from the backend's BANK_FEE_BPS (default 25) and is off-chain;
 * it is not sendFeeBps. Rate is the app's existing useExchangeRates (NGN per
 * USD x USDC price). When it is only the static fallback, no quote is shown
 * rather than a made-up one.
 */
export function BankPanel() {
  const { address } = useAccount();
  const { balances } = useTokenBalances();
  const { rates } = useExchangeRates();

  const rows = useBankStore((s) => (address ? s.rows[address.toLowerCase()] : undefined)) ?? EMPTY_ROWS;
  const addRow = useBankStore((s) => s.addRow);
  const removeRow = useBankStore((s) => s.removeRow);

  const [config, setConfig] = useState<BankConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(true);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [bankName, setBankName] = useState("");
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [enquiring, setEnquiring] = useState(false);
  const [enquiryError, setEnquiryError] = useState<string | null>(null);

  const [ngnAmount, setNgnAmount] = useState("");

  const { treasury } = useTreasuryAddress();
  const { cashout, busy: cashingOut, error: cashoutError, step: cashoutStep } = useBankCashout();
  const [payout, setPayout] = useState<{
    result: BankCashoutResult;
    status: "pending" | "success" | "failed";
    ngn: number;
    row: BankRow;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${BACKEND_URL}/bank/config`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && typeof data?.feeBps === "number" && typeof data?.live === "boolean") {
          setConfig({ feeBps: data.feeBps, live: data.live });
        } else {
          setConfig(null);
        }
      } catch {
        if (!cancelled) setConfig(null);
      } finally {
        if (!cancelled) setConfigLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // A payout the provider accepted but hasn't confirmed: poll its real status. Never flips to success on its own.
  useEffect(() => {
    if (!payout || payout.status !== "pending") return;
    let cancelled = false;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      try {
        const res = await fetch(`${BACKEND_URL}/bank/cashout/status?reference=${encodeURIComponent(payout.result.reference)}`);
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && data?.status === "success") {
          setPayout((p) => (p ? { ...p, status: "success" } : p));
        } else if (res.ok && data?.status === "failed") {
          setPayout((p) => (p ? { ...p, status: "failed" } : p));
        }
      } catch {
        // transient — keep polling
      }
      if (tries >= 60) clearInterval(timer);
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [payout]);

  const rowKey = (r: BankRow) => `${r.bankCode}:${r.accountNumber}`;
  const selectedRow = rows.find((r) => rowKey(r) === selectedKey) ?? rows[0] ?? null;

  const live = config?.live === true;

  async function handleVerify() {
    if (!address || !live || enquiring) return;
    const name = bankName.trim();
    const code = bankCode.trim();
    const number = accountNumber.trim();
    if (!name || !code || !number) {
      setEnquiryError("Enter the bank name, bank code and account number.");
      return;
    }
    setEnquiring(true);
    setEnquiryError(null);
    try {
      const res = await fetch(`${BACKEND_URL}/bank/enquire`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bankCode: code, accountNumber: number }),
      });
      const data = await res.json().catch(() => null);
      const accountName = typeof data?.accountName === "string" ? data.accountName.trim() : "";
      // Save only on a real, successful name enquiry — nothing else saves.
      if (res.ok && data?.enquiryOk === true && accountName) {
        addRow(address, { bankCode: code, bankName: name, accountNumber: number, accountName });
        setSelectedKey(`${code}:${number}`);
        setBankName("");
        setBankCode("");
        setAccountNumber("");
        setShowForm(false);
      } else {
        setEnquiryError(typeof data?.error === "string" ? data.error : "Account name could not be verified.");
      }
    } catch {
      setEnquiryError("Account name could not be verified.");
    } finally {
      setEnquiring(false);
    }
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

  // Crypto leg must be a real price too — the server refuses a payout without both legs.
  const canWithdraw =
    live && !!address && !!treasury && !!selectedRow && quote !== null && !insufficient && rates.cryptoSource !== "fallback" && !cashingOut;

  async function handleWithdraw() {
    if (!canWithdraw || !address || !selectedRow || !quote) return;
    const result = await cashout({
      ngnAmount: ngn,
      displayedGrossUsdc: quote.gross,
      bankCode: selectedRow.bankCode,
      accountNumber: selectedRow.accountNumber,
      wallet: address,
    });
    if (result) setPayout({ result, status: result.status, ngn, row: selectedRow });
  }

  // Receipt / status — only after the backend returned a real payout result.
  if (payout) {
    const { result, status, ngn: paidNgn, row } = payout;
    const last4 = row.accountNumber.slice(-4);
    return (
      <ReceiptCard
        status={status}
        title={status === "success" ? "Paid to your bank" : status === "failed" ? "Payout failed" : "Payout processing"}
        subtitle={status === "pending" ? "Your bank payout has been accepted and is not confirmed yet." : undefined}
        rows={[
          { label: "You received", value: `₦${paidNgn.toLocaleString("en-US", { maximumFractionDigits: 2 })}` },
          { label: "To", value: row.accountName },
          { label: "Bank", value: `${row.bankName} ····${last4}` },
          { label: "USDC paid", value: `${result.usdcPaid.toLocaleString("en-US", { maximumFractionDigits: 6 })} USDC` },
          { label: "Reference", value: result.reference, mono: true },
        ]}
        explorerUrl={`https://testnet.arcscan.app/tx/${result.hash}`}
        footerNote={
          status === "failed"
            ? `The provider did not complete this payout. Your USDC is held at the vLitePay treasury — contact support with tx ${result.hash} and reference ${result.reference}.`
            : undefined
        }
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
      <div className="flex items-center gap-2 px-1">
        <Landmark size={16} className="text-vlite-purple dark:text-vlite-cyan" />
        <h2 className="text-sm font-semibold">Cash out to bank</h2>
        <span className="text-xs text-ink-muted">· USDC on Arc</span>
      </div>

      <div className="flex flex-col gap-4">
      {/* Card 1 — Bank account */}
      <div className={clsx(cardClass, "space-y-4")}>
      {!configLoading && !live && (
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
              setEnquiryError(null);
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
          const active = selectedRow !== null && rowKey(r) === rowKey(selectedRow);
          return (
            <div
              key={rowKey(r)}
              className={clsx(
                "w-full rounded-xl px-3 py-2.5 flex items-start justify-between gap-2 transition-colors",
                active ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-light dark:text-ink-dark"
              )}
            >
              <button onClick={() => setSelectedKey(rowKey(r))} className="text-left min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{r.bankName}</p>
                <p className={clsx("text-xs stat-mono truncate", active ? "opacity-90" : "text-ink-muted")}>
                  {r.accountName} — {r.accountNumber}
                </p>
              </button>
              <button
                onClick={() => address && removeRow(address, r.bankCode, r.accountNumber)}
                aria-label="Remove bank account"
                className="shrink-0 p-1"
              >
                <X size={13} className={active ? "opacity-80" : "text-ink-muted hover:text-danger"} />
              </button>
            </div>
          );
        })}

        {showForm && (
          <div className="space-y-2 rounded-xl bg-white/40 dark:bg-white/5 p-3">
            <input value={bankName} onChange={(e) => setBankName(e.target.value)} placeholder="Bank name" className={inputClass} />
            <input value={bankCode} onChange={(e) => setBankCode(e.target.value)} placeholder="Bank code" className={clsx(inputClass, "stat-mono")} />
            <input
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, 10))}
              inputMode="numeric"
              placeholder="Account number (10 digits)"
              className={clsx(inputClass, "stat-mono")}
            />
            <p className="text-[11px] text-ink-muted">The account name is filled in from the bank&apos;s name enquiry. It can&apos;t be typed.</p>
            {enquiryError && <p className="text-sm text-danger">{enquiryError}</p>}
            <button
              onClick={handleVerify}
              disabled={!live || !address || enquiring}
              className="btn-vlite-primary w-full !py-2 text-sm flex items-center justify-center gap-1.5"
            >
              {enquiring ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Verifying…
                </>
              ) : (
                "Verify & save"
              )}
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

      {cashoutError && <p className="text-sm text-danger">{cashoutError}</p>}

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
    </div>
  );
}
