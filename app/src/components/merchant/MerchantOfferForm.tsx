"use client";

import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { useState } from "react";
import { formatUnits, parseUnits } from "viem";
import clsx from "clsx";
import { Pencil, Plus } from "lucide-react";
import { TOKENS, TokenSymbol, FIAT_CURRENCIES, FiatCode } from "@/lib/constants";
import { Offer, OfferSide } from "@/lib/types/p2p";
import { useMerchantActions } from "@/hooks/useMerchantActions";
import { useAllowance } from "@/hooks/useAllowance";
import { useEscrowActions } from "@/hooks/useEscrowActions";
import { PAYMENT_METHOD_DEFS, PAYMENT_METHODS, buildTerms, parseTerms, sanitizePaymentLabel } from "@/lib/paymentMethods";

export function MerchantOfferForm({
  onCreated,
  editOffer,
  onDone,
  onCancel,
}: {
  onCreated?: () => void;
  /** Edit mode: the same form prefilled from an existing offer (rate, min, max, terms with the PAY trailer turned into chips) that
   * saves through P2PEscrow.updateOffer. Side, token and fiat are fixed on-chain, so they are shown but not editable. */
  editOffer?: Offer;
  onDone?: () => void;
  onCancel?: () => void;
}) {
  const { createOffer, updateOffer, busy, error } = useMerchantActions();
  const editing = !!editOffer;

  const [side, setSide] = useState<OfferSide>(editOffer?.side ?? OfferSide.MerchantSells);
  const [token, setToken] = useState<TokenSymbol>(editOffer?.tokenSymbol ?? "USDC");
  const [fiat, setFiat] = useState<FiatCode>((editOffer?.fiatCurrency as FiatCode | undefined) ?? FIAT_CURRENCIES[0].code);
  const [rate, setRate] = useState(editOffer ? formatUnits(editOffer.rate, 18) : "");
  const [min, setMin] = useState(editOffer ? formatUnits(editOffer.minAmount, TOKENS[editOffer.tokenSymbol].decimals) : "");
  const [max, setMax] = useState(editOffer ? formatUnits(editOffer.maxAmount, TOKENS[editOffer.tokenSymbol].decimals) : "");
  const initial = parseTerms(editOffer?.terms);
  const [terms, setTerms] = useState(initial.text);
  // Accepted payment methods: chips for the known ones; any other saved label comes back as "Other" with its text.
  const initialKnown = initial.methods.filter((m) => (PAYMENT_METHODS as readonly string[]).includes(m) && m !== "Other");
  const initialCustom = initial.methods.filter((m) => !(PAYMENT_METHODS as readonly string[]).includes(m));
  const [methods, setMethods] = useState<string[]>([...initialKnown, ...(initialCustom.length || initial.methods.includes("Other") ? ["Other"] : [])]);
  const [otherLabel, setOtherLabel] = useState(initialCustom[0] ?? "");

  // Labels written on-chain: "Other" becomes the merchant's own short name when they typed one (names only, never account numbers).
  const selectedLabels = methods.map((m) => (m === "Other" ? sanitizePaymentLabel(otherLabel) || "Other" : m));
  function toggleMethod(m: string) {
    setMethods((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  }

  const decimals = TOKENS[token].decimals;
  const valid = Number(rate) > 0 && Number(min) > 0 && Number(max) >= Number(min);

  // "I'm selling crypto" offers have P2PEscrow pull funds directly from the
  // MERCHANT's wallet the moment a buyer accepts (see P2PEscrow.acceptOffer,
  // the `o.side == OfferSide.MerchantSells` branch: `safeTransferFrom(o.merchant, ...)`).
  // Without the merchant approving the escrow contract in advance, that
  // transferFrom simply reverts — which is exactly what made "Accept Offer"
  // fail to go through. This form previously just told merchants in text to
  // "approve beforehand"; it's now a real step, reusing the same
  // useAllowance/approveToken pattern the offer-accept page already uses.
  const maxUnits = Number(max) > 0 ? parseUnits(max, decimals) : 0n;
  const { allowance, refetch: refetchAllowance } = useAllowance(token);
  const { approveToken, busy: approveBusy, error: approveError } = useEscrowActions();
  const needsApproval = side === OfferSide.MerchantSells && maxUnits > 0n && allowance < maxUnits;

  async function handleSubmit() {
    if (!valid) return;

    if (needsApproval) {
      const approved = await approveToken(token, maxUnits);
      if (!approved) return;
      await refetchAllowance();
    }

    const rateScaled = parseUnits(rate, 18); // rate is fiat-per-token, scaled 1e18 in the contract
    const minUnits = parseUnits(min, decimals);

    if (editOffer) {
      const saved = await updateOffer(editOffer.id, rateScaled, minUnits, maxUnits, buildTerms(terms, selectedLabels));
      if (saved) onDone?.();
      return;
    }

    const hash = await createOffer(side, TOKENS[token].address, fiat, rateScaled, minUnits, maxUnits, buildTerms(terms, selectedLabels));
    if (hash) {
      setRate("");
      setMin("");
      setMax("");
      setTerms("");
      setMethods([]);
      setOtherLabel("");
      onCreated?.();
    }
  }

  const isBusy = busy || approveBusy;

  return (
    <div className="glass-panel p-5 space-y-4">
      <h3 className="font-semibold flex items-center gap-2">
        {editing ? <Pencil size={16} className="text-vlite-cyan" /> : <Plus size={16} className="text-vlite-cyan" />}
        {editing ? "Edit offer" : "Post a new offer"}
      </h3>

      {editing && (
        <p className="text-xs text-ink-muted">
          {side === OfferSide.MerchantSells ? "Selling" : "Buying"} {token} · {fiat}. Side, token and currency can't be changed on an existing offer.
        </p>
      )}

      {!editing && (
      <div className="glass-panel-flush rounded-2xl p-1 flex">
        {[
          { label: "I'm selling crypto", value: OfferSide.MerchantSells },
          { label: "I'm buying crypto", value: OfferSide.MerchantBuys },
        ].map((opt) => (
          <button
            key={opt.label}
            onClick={() => setSide(opt.value)}
            className={clsx(
              "flex-1 rounded-xl py-2 text-xs font-semibold transition-colors",
              side === opt.value ? "bg-vlite-navy-light text-white" : "text-ink-muted"
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
      )}

      {!editing && (
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-ink-muted">Token</label>
          <select
            value={token}
            onChange={(e) => setToken(e.target.value as TokenSymbol)}
            className="w-full mt-1 rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          >
            {(Object.keys(TOKENS) as TokenSymbol[]).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-xs text-ink-muted">Fiat currency</label>
          <select
            value={fiat}
            onChange={(e) => setFiat(e.target.value as FiatCode)}
            className="w-full mt-1 rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          >
            {FIAT_CURRENCIES.map((f) => (
              <option key={f.code} value={f.code}>
                {f.flag} {f.code}
              </option>
            ))}
          </select>
        </div>
      </div>
      )}

      <div>
        <label className="text-xs text-ink-muted">Rate ({fiat} per 1 {token})</label>
        <input
          type="number"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          placeholder="e.g. 1550"
          className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-ink-muted">Min ({token})</label>
          <input
            type="number"
            value={min}
            onChange={(e) => setMin(e.target.value)}
            className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          />
        </div>
        <div>
          <label className="text-xs text-ink-muted">Max ({token})</label>
          <input
            type="number"
            value={max}
            onChange={(e) => setMax(e.target.value)}
            className="w-full mt-1 stat-mono rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          />
        </div>
      </div>

      <div>
        <label className="text-xs text-ink-muted">Terms &amp; conditions</label>
        <textarea
          value={terms}
          onChange={(e) => setTerms(e.target.value)}
          rows={2}
          placeholder="e.g. Fast release, online 9am-9pm WAT"
          className="w-full mt-1 rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan resize-none"
        />
      </div>

      <div>
        <label className="text-xs text-ink-muted">Accepted payment methods</label>
        <div className="flex flex-wrap gap-2 mt-1.5">
          {PAYMENT_METHOD_DEFS.map((d) => {
            const on = methods.includes(d.label);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => toggleMethod(d.label)}
                aria-pressed={on}
                className={clsx(
                  "rounded-full px-3 py-1.5 text-xs font-medium border transition-colors",
                  on ? clsx(d.chipClass, "ring-1 ring-current") : "bg-white/50 dark:bg-white/5 border-white/30 dark:border-white/10 text-ink-muted"
                )}
              >
                {d.label}
              </button>
            );
          })}
        </div>
        {methods.includes("Other") && (
          <input
            value={otherLabel}
            onChange={(e) => setOtherLabel(e.target.value)}
            maxLength={24}
            placeholder="Method name (optional)"
            className="w-full mt-2 rounded-xl px-3 py-2.5 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
          />
        )}
        <p className="text-[11px] text-ink-muted mt-1.5">Names only. Never put account numbers here.</p>
      </div>

      {side === OfferSide.MerchantSells && (
        <p className="text-[11px] text-ink-muted bg-white/40 dark:bg-white/5 rounded-xl px-3 py-2">
          Selling offers pull funds directly from your wallet when a buyer accepts. If your current approval to the
          escrow contract is below your max amount, posting will first ask you to approve it.
        </p>
      )}

      <ErrorNotice message={error || approveError} />

      <div className="flex gap-2">
        <button onClick={handleSubmit} disabled={!valid || isBusy} className="btn-vlite-primary flex-1">
          {isBusy
            ? needsApproval
              ? "Approving…"
              : editing
              ? "Saving…"
              : "Posting…"
            : needsApproval
            ? editing
              ? "Approve & Save"
              : "Approve & Post Offer"
            : editing
            ? "Save changes"
            : "Post Offer"}
        </button>
        {editing && (
          <button onClick={onCancel} disabled={isBusy} className="btn-vlite-secondary">
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
