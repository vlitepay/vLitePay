"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { Landmark, Plus, X } from "lucide-react";
import { useProfileStore } from "@/store/useProfileStore";
import { FIAT_CURRENCIES, FiatCode } from "@/lib/constants";

export function BankDetailsEditor() {
  const { address } = useAccount();
  const profile = useProfileStore((s) => s.getProfile(address));
  const addBankAccount = useProfileStore((s) => s.addBankAccount);
  const removeBankAccount = useProfileStore((s) => s.removeBankAccount);

  const [currency, setCurrency] = useState<FiatCode>(FIAT_CURRENCIES[0].code);
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [showForm, setShowForm] = useState(false);

  function handleAdd() {
    if (!address || !bankName || !accountName || !accountNumber) return;
    addBankAccount(address, { id: `${Date.now()}`, currency, bankName, accountName, accountNumber });
    setBankName("");
    setAccountName("");
    setAccountNumber("");
    setShowForm(false);
  }

  const inputClass =
    "w-full rounded-xl px-3.5 py-2.5 bg-white/60 dark:bg-white/5 border border-black/[0.06] dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan/60 transition-shadow";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold flex items-center gap-1.5 tracking-tight">
          <Landmark size={14} className="text-vlite-gold" /> Bank details
        </h3>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="text-xs font-semibold text-vlite-purple dark:text-vlite-cyan transition-opacity hover:opacity-80 active:scale-95"
        >
          {showForm ? "Cancel" : "+ Add"}
        </button>
      </div>

      <p className="text-[11px] text-ink-muted leading-relaxed">
        Speeds up P2P trades. Shared only when you choose to send it in a trade chat.
      </p>

      {profile.bankAccounts.length > 0 && (
        <div className="space-y-2">
          {profile.bankAccounts.map((b) => {
            const fiat = FIAT_CURRENCIES.find((f) => f.code === b.currency);
            return (
              <div
                key={b.id}
                className="rounded-2xl glass-panel-flush px-3.5 py-3 text-sm flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold tracking-tight">
                    {fiat?.flag} {b.bankName}{" "}
                    <span className="text-ink-muted font-medium">· {b.currency}</span>
                  </p>
                  <p className="text-xs text-ink-muted stat-mono mt-0.5 truncate">
                    {b.accountName} — {b.accountNumber}
                  </p>
                </div>
                <button
                  onClick={() => address && removeBankAccount(address, b.id)}
                  aria-label="Remove bank account"
                  className="shrink-0 h-8 w-8 rounded-full flex items-center justify-center text-ink-muted hover:text-danger hover:bg-danger/10 transition-colors"
                >
                  <X size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="space-y-2.5 rounded-2xl glass-panel-flush p-3.5">
          <select value={currency} onChange={(e) => setCurrency(e.target.value as FiatCode)} className={inputClass}>
            {FIAT_CURRENCIES.map((f) => (
              <option key={f.code} value={f.code}>
                {f.flag} {f.code} · {f.label}
              </option>
            ))}
          </select>
          <input
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
            placeholder="Bank name"
            className={inputClass}
          />
          <input
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Account holder name"
            className={inputClass}
          />
          <input
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="Account number / IBAN"
            className={`${inputClass} stat-mono`}
          />
          <button
            onClick={handleAdd}
            className="btn-vlite-primary w-full !py-2.5 text-sm flex items-center justify-center gap-1.5"
          >
            <Plus size={14} /> Save bank account
          </button>
        </div>
      )}
    </div>
  );
}
