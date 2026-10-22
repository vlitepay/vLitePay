"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccount, useDisconnect } from "wagmi";
import clsx from "clsx";
import { Info, Loader2, ShieldCheck } from "lucide-react";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { TokenIcon } from "@/components/TokenIcon";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useEarnVaults, useAppKitEarn, useEarnPositions } from "@/hooks/useAppKitEarn";
import { formatEarnShares, formatEarnApy, pickVaultPerAsset } from "@/lib/appKitEarn";
import type { EarnVault } from "@/lib/appKitEarn";
import { formatTokenAmount } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { useVLiteStore } from "@/store/useVLiteStore";
import { ReceiptCard } from "@/components/ReceiptCard";
import { ARC_TOKEN_READ_MESSAGE } from "@/lib/circleErrors";

// Same rule as AppKitSwapPanel.tsx — kept as its own copy rather than a shared import so this file doesn't reach into
// transfer/AppKitSwapPanel.tsx. The sign-in prompt shows ONLY for the hook's dead-session verdict ("Session expired. Sign in again.").
const SESSION_EXPIRED_SUBSTRINGS = ["session expired"];
function isSessionExpiredError(message: string): boolean {
  const lower = message.toLowerCase();
  return SESSION_EXPIRED_SUBSTRINGS.some((s) => lower.includes(s));
}

/**
 * Circle App Kit Earn (docs: https://docs.arc.network/app-kit/references/sdk-reference,
 * kit.earn.*) — idle-yield vaults on Arc Testnet, USDC/EURC only, no
 * cirBTC, no cross-chain, no new vault contract. Same AppKit instance and
 * the same two connection paths as Swap (see AppKitSwapPanel.tsx's own
 * doc comment): WalletConnect/injected wallets read and write entirely
 * client-side; Circle Digital Wallets (email/Google) go through
 * /api/earn/*, solving each signing challenge through the same SDK
 * PIN/biometric flow Send/P2P/Swap already use.
 *
 * No mocked vaults, ever — exploreVaults()'s real (possibly empty) result
 * is the only source of rows, and Deposit/Withdraw stay disabled with no
 * vault selected. No APY, protocol, badge, or balance is shown unless the
 * kit actually returned one (see lib/appKitEarn.ts's field-shape caveat).
 * Never toasts or shows a success receipt without a real txHash.
 */
export function EarnPanel() {
  const { isConnected, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const authMethod = useVLiteStore((s) => s.authMethod);
  const clearAuth = useVLiteStore((s) => s.clearAuth);
  function handleSignOut() {
    if (isConnected) disconnect();
    if (authMethod === "circle-email") clearAuth();
  }

  const { balances, refetch: refetchBalances } = useTokenBalances();
  const { vaults: allVaults, loading: vaultsLoading, error: vaultsError } = useEarnVaults();
  // Read-only: which explored vaults the user already holds, so the one-row-per-asset list keeps the vault they can withdraw from.
  const { positions: heldPositions } = useEarnPositions(allVaults);
  const vaults = useMemo(() => {
    const supplied: Record<string, number> = {};
    for (const [addr, pos] of Object.entries(heldPositions)) supplied[addr] = pos?.currentBalance ? Number(pos.currentBalance) || 0 : 0;
    return pickVaultPerAsset(allVaults, supplied);
  }, [allVaults, heldPositions]);
  const { deposit, withdraw, busy, error, result, position, loadPosition, reset } = useAppKitEarn();
  const markFirstActionComplete = useVLiteStore((s) => s.markFirstActionComplete);

  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [selectedVaultAddress, setSelectedVaultAddress] = useState<string | null>(null);
  const [amount, setAmount] = useState("");

  const selectedVault = vaults?.find((v) => v.vaultAddress === selectedVaultAddress) ?? null;

  // Default to the top vault (exploreVaults already sorts by APY) once
  // vaults load, and re-pick if the current selection disappears.
  useEffect(() => {
    if (!vaults || vaults.length === 0) {
      setSelectedVaultAddress(null);
      return;
    }
    if (!selectedVaultAddress || !vaults.some((v) => v.vaultAddress === selectedVaultAddress)) {
      setSelectedVaultAddress(vaults[0].vaultAddress);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaults]);

  useEffect(() => {
    if (selectedVaultAddress && isConnected) loadPosition(selectedVaultAddress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVaultAddress, isConnected, connector?.id]);

  // Fires only once a real transaction hash exists.
  useEffect(() => {
    if (!result) return;
    markFirstActionComplete();
    refetchBalances();
    if (selectedVaultAddress) loadPosition(selectedVaultAddress);
    notify({
      category: "send",
      title: mode === "deposit" ? "Earn deposit complete" : "Earn withdrawal complete",
      message: `${result.amount} ${selectedVault?.asset ?? ""} ${mode === "deposit" ? "deposited into" : "withdrawn from"} ${
        selectedVault?.protocol ?? "the vault"
      } via Circle App Kit Earn.`,
      href: "/transfer?tab=earn",
      // Short receipt (action + amount + token), saved so Home → Recent / Profile History can reopen it. No fee line.
      receipt: {
        status: "success",
        title: mode === "deposit" ? "Deposited!" : "Withdrawn!",
        rows: [
          { label: "Action", value: mode === "deposit" ? "Earn deposit" : "Earn withdrawal" },
          { label: "Amount", value: `${result.amount} ${selectedVault?.asset ?? ""}`.trim() },
          { label: "Vault", value: selectedVault?.protocol ?? selectedVault?.asset ?? "—" },
        ],
        explorerUrl: result.explorerUrl,
        explorerLabel: "View on Arc Explorer",
        shareTitle: "vLitePay Earn",
        shareUrl: result.explorerUrl,
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  function renderEarnError() {
    if (!error) return null;
    if (isSessionExpiredError(error)) {
      return (
        <button onClick={handleSignOut} className="text-sm text-danger underline text-left">
          Session expired. Sign in again.
        </button>
      );
    }
    // A failed Arc USDC read is a soft failure: a quiet hint with a retry, never a red block. Confirm stays usable (it is gated on
    // the balances already loaded, not on this message).
    if (error === ARC_TOKEN_READ_MESSAGE) {
      return (
        <p className="text-sm text-ink-muted">
          {error}{" "}
          <button type="button" onClick={handleConfirm} disabled={busy} className="underline text-vlite-purple dark:text-vlite-cyan disabled:opacity-50">
            Retry
          </button>
        </p>
      );
    }
    return <p className="text-sm text-danger">{error}</p>;
  }

  const decimals = selectedVault ? (TOKENS[selectedVault.asset as TokenSymbol]?.decimals ?? 6) : 6;
  const numericAmount = Number(amount) || 0;
  const spotBalance = selectedVault ? (balances[selectedVault.asset as TokenSymbol] ?? 0) : 0;
  const positionBalance = position?.currentBalance ? Number(position.currentBalance) : null;
  const withdrawableBalance = positionBalance ?? 0;
  const maxAmount = mode === "deposit" ? spotBalance : withdrawableBalance;

  const canSubmit =
    isConnected &&
    !!selectedVault &&
    numericAmount > 0 &&
    numericAmount <= maxAmount &&
    (mode !== "withdraw" || positionBalance !== null);

  function switchMode(next: "deposit" | "withdraw") {
    setMode(next);
    setAmount("");
    reset();
  }

  function selectVault(v: EarnVault) {
    setSelectedVaultAddress(v.vaultAddress);
    setAmount("");
    reset();
  }

  async function handleConfirm() {
    if (!selectedVault || !canSubmit) return;
    const amountStr = numericAmount.toFixed(decimals);
    if (mode === "deposit") {
      await deposit(selectedVault.vaultAddress, amountStr);
    } else {
      await withdraw(selectedVault.vaultAddress, amountStr);
    }
  }

  // --- Success receipt: only ever reached with a real txHash ---
  if (result) {
    return (
      <ReceiptCard
        status="success"
        title={mode === "deposit" ? "Deposited!" : "Withdrawn!"}
        rows={[
          { label: "Vault", value: selectedVault?.protocol ?? selectedVault?.asset ?? "—" },
          { label: "Amount", value: `${result.amount} ${selectedVault?.asset ?? ""}` },
          { label: "Transaction", value: result.txHash, mono: true },
        ]}
        explorerUrl={result.explorerUrl}
        explorerLabel="View on Arc Explorer"
        shareTitle="vLitePay Earn"
        shareText={`${mode === "deposit" ? "Deposited" : "Withdrew"} ${result.amount} ${selectedVault?.asset ?? ""} ${
          mode === "deposit" ? "into" : "from"
        } Arc Earn via vLitePay`}
        shareUrl={result.explorerUrl}
        onDone={() => {
          reset();
          setAmount("");
          if (selectedVaultAddress) loadPosition(selectedVaultAddress);
        }}
        doneLabel={mode === "deposit" ? "Deposit again" : "Withdraw again"}
      />
    );
  }

  // Same card treatment and gap as the Swap screen: no inset top-edge line.
  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  return (
    <div className="space-y-4">
      {!isConnected && (
        <div className="rounded-2xl bg-white/40 dark:bg-white/5 p-3 text-sm flex gap-2 items-start">
          <Info size={16} className="shrink-0 mt-0.5 text-ink-muted" />
          <p className="text-ink-muted">Connect a wallet to use Earn.</p>
        </div>
      )}

      <div className="flex flex-col gap-4">
      {/* Card 1 — Vault (rows + risk line) */}
      <div className={cardClass}>
        <label className="text-xs text-ink-muted mb-1.5 block">Vault</label>

        {vaultsLoading ? (
          <div className="glass-panel-flush rounded-xl p-4 text-sm text-ink-muted text-center animate-pulse">Loading vaults…</div>
        ) : vaultsError ? (
          <div className="rounded-2xl bg-white/40 dark:bg-white/5 p-3 text-sm text-danger">{vaultsError}</div>
        ) : !vaults || vaults.length === 0 ? (
          <div className="rounded-2xl bg-white/40 dark:bg-white/5 p-4 text-sm text-ink-muted text-center">
            No Earn vaults available on Arc Testnet right now.
          </div>
        ) : (
          <div className="space-y-2">
            {vaults.map((v) => (
              <button
                key={v.vaultAddress}
                onClick={() => selectVault(v)}
                className={clsx(
                  "w-full rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition-colors text-left",
                  selectedVaultAddress === v.vaultAddress ? "bg-vlite-navy-light text-white" : "glass-panel-flush text-ink-light dark:text-ink-dark"
                )}
              >
                <span className="flex items-center gap-2 text-sm font-medium min-w-0">
                  <TokenIcon symbol={v.asset as TokenSymbol} size={20} />
                  <span className="flex flex-col items-start min-w-0">
                    <span className="truncate">{v.asset}</span>
                    {v.guarded && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-90">
                        <ShieldCheck size={10} /> Circle Guarded
                      </span>
                    )}
                  </span>
                </span>
                <span className="stat-mono text-sm font-semibold shrink-0">{v.apy !== undefined ? `${formatEarnApy(v.apy)} APY` : "—"}</span>
              </button>
            ))}
          </div>
        )}

        {selectedVault && positionBalance !== null && positionBalance > 0 && (
          <p className="text-xs text-ink-muted mt-2 stat-mono">
            Supplied: {formatTokenAmount(positionBalance, selectedVault.asset as TokenSymbol)} {selectedVault.asset}
          </p>
        )}

        <p className="text-[11px] text-ink-muted mt-2">Yield is not guaranteed. Vault and market risk apply.</p>
      </div>

      {selectedVault && (
        /* Card 2 — Amount (Deposit/Withdraw switch, amount, Max, balance) */
        <div className={clsx(cardClass, "space-y-4")}>
          <div className="glass-panel-flush rounded-2xl p-1 flex">
            {(["deposit", "withdraw"] as const).map((m) => (
              <button
                key={m}
                onClick={() => switchMode(m)}
                className={clsx(
                  "flex-1 rounded-xl py-2 text-sm font-semibold capitalize transition-colors",
                  mode === m ? "bg-vlite-navy-light text-white" : "text-ink-muted"
                )}
              >
                {m}
              </button>
            ))}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-ink-muted">Amount</label>
              <button
                onClick={() => {
                  setAmount(String(maxAmount));
                  reset();
                }}
                className="text-xs font-semibold text-vlite-purple dark:text-vlite-cyan hover:underline"
              >
                Max
              </button>
            </div>
            <input
              type="number"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                reset();
              }}
              disabled={!isConnected}
              placeholder="0.00"
              className="w-full stat-mono text-3xl font-bold bg-transparent outline-none border-b-2 border-white/20 dark:border-white/10 focus:border-vlite-cyan pb-2 disabled:opacity-50"
            />
            <p className="text-xs text-ink-muted mt-1.5 stat-mono">
              {mode === "deposit"
                ? `Spot balance: ${formatTokenAmount(spotBalance, selectedVault.asset as TokenSymbol)} ${selectedVault.asset}`
                : position === null
                  ? "In Earn: —"
                  : `In Earn: ${formatTokenAmount(withdrawableBalance, selectedVault.asset as TokenSymbol)} ${selectedVault.asset}${
                      formatEarnShares(position.shares) ? ` (${formatEarnShares(position.shares)} shares)` : ""
                    }`}
            </p>
          </div>
        </div>
      )}
      </div>

      {selectedVault && (
        <>
          {renderEarnError()}

          <button onClick={handleConfirm} disabled={!canSubmit || busy} className="btn-vlite-primary w-full">
            {busy ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                {mode === "deposit" ? "Confirming deposit…" : "Confirming withdrawal…"}
              </>
            ) : mode === "deposit" ? (
              "Confirm deposit"
            ) : (
              "Confirm withdrawal"
            )}
          </button>
        </>
      )}
    </div>
  );
}
