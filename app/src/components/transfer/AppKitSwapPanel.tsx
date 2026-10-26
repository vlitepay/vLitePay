"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAccount, useDisconnect } from "wagmi";
import { ArrowDownUp, ChevronRight, Info, Loader2 } from "lucide-react";
import { APPKIT_SWAP_TOKENS, AppKitSwapToken, TOKENS } from "@/lib/constants";
import { TokenIcon } from "@/components/TokenIcon";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { useAppKitSwap, useAppKitSwapAvailability } from "@/hooks/useAppKitSwap";
import { formatTokenAmount } from "@/lib/utils";
import { notify } from "@/lib/notify";
import { useVLiteStore } from "@/store/useVLiteStore";
import { ReceiptCard } from "@/components/ReceiptCard";

// The sign-in prompt shows ONLY for the hook's own dead-session verdict ("Session expired. Sign in again." — see
// lib/circleErrors.ts). Stale-looking auth text, "401" or a network failure no longer counts: those read "Couldn't complete.
// Try again." / "Network busy. Try again." and leave the person signed in.
const SESSION_EXPIRED_SUBSTRINGS = ["session expired"];

function isSessionExpiredError(message: string): boolean {
  const lower = message.toLowerCase();
  return SESSION_EXPIRED_SUBSTRINGS.some((s) => lower.includes(s));
}

/** Arc explorer link for a tx hash — the same base URL Send and Earn receipts use. Undefined when there is no hash. */
function arcTxUrl(hash?: string): string | undefined {
  return hash ? `https://testnet.arcscan.app/tx/${hash}` : undefined;
}

/**
 * Circle App Kit Swap (docs: https://docs.arc.network/app-kit/swap) — the
 * default, live Swap rail on Arc Testnet. USDC, EURC, and cirBTC only, no
 * cross-chain this pass, matching Arc Testnet's official supported set.
 *
 * Works for both connection types: WalletConnect/injected wallets quote
 * and execute client-side against their own EIP-1193 provider; Circle
 * Digital Wallets (email/Google) go through /api/swap/estimate +
 * /api/swap/execute, driving Circle's real user-controlled wallet adapter
 * server-side and solving the resulting signing challenge through the
 * same SDK PIN/biometric flow Send/P2P already use (see
 * hooks/useAppKitSwap.ts).
 *
 * A success receipt means the kit finished the swap without throwing after the
 * user confirmed (a quote/estimate alone is never a swap). The tx hash and
 * explorer link are shown when present and simply omitted when not.
 */
export function AppKitSwapPanel() {
  const { available } = useAppKitSwapAvailability();
  const { balances, refetch: refetchBalances } = useTokenBalances();
  const { quote, quoting, getQuote, executeSwap, swapping, error, result, reset } = useAppKitSwap();
  const markFirstActionComplete = useVLiteStore((s) => s.markFirstActionComplete);

  // Same sign-out logic as the header account menu's "Sign out" (see
  // WalletConnectButton.tsx's handleLogout) — kept here rather than shared,
  // since this is only reachable from the one optional tap target below and
  // touches none of the actual session-refresh internals.
  const { isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const authMethod = useVLiteStore((s) => s.authMethod);
  const clearAuth = useVLiteStore((s) => s.clearAuth);
  function handleSignOut() {
    if (isConnected) disconnect();
    if (authMethod === "circle-email") clearAuth();
  }

  function renderSwapError() {
    if (!error) return null;
    if (isSessionExpiredError(error)) {
      return (
        <button onClick={handleSignOut} className="text-sm text-danger underline text-left">
          Session expired. Sign in again.
        </button>
      );
    }
    return <p className="text-sm text-danger">{error}</p>;
  }

  const [fromToken, setFromToken] = useState<AppKitSwapToken>("USDC");
  const [toToken, setToToken] = useState<AppKitSwapToken>("EURC");
  const [amount, setAmount] = useState("");
  // Which token picker is open (opened from the pill's chevron only).
  const [picker, setPicker] = useState<"from" | "to" | null>(null);
  const fromPickerRef = useRef<HTMLDivElement>(null);
  const toPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!picker) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (fromPickerRef.current?.contains(target) || toPickerRef.current?.contains(target)) return;
      setPicker(null);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [picker]);

  const decimals = TOKENS[fromToken].decimals;
  const numericAmount = Number(amount) || 0;
  const balance = balances[fromToken] ?? 0;
  const canQuote = available && numericAmount > 0 && numericAmount <= balance;

  const quotedToAmount = useMemo(() => {
    if (!quote?.estimatedOutput) return null;
    return Number(quote.estimatedOutput.amount);
  }, [quote]);

  // Fires only once a real transaction hash exists — a quote or an
  // in-flight swap never triggers this.
  useEffect(() => {
    if (!result) return;
    markFirstActionComplete();
    refetchBalances();
    notify({
      category: "send",
      title: "Swap complete",
      message: `${result.amountIn} ${result.tokenIn} swapped to ${result.amountOut} ${result.tokenOut} via Circle App Kit.`,
      href: "/transfer",
      // The receipt the success screen shows, saved so Home → Recent / Profile History can reopen it. No fee line.
      receipt: {
        status: "success",
        title: "Swapped!",
        rows: [
          { label: "You paid", value: `${result.amountIn} ${result.tokenIn}` },
          { label: "You received", value: `${result.amountOut} ${result.tokenOut}` },
          { label: "Status", value: "Confirmed" },
        ],
        explorerUrl: arcTxUrl(result.txHash),
        explorerLabel: "View on Arc Explorer",
        shareTitle: "vLitePay swap",
        shareText: `Swapped ${result.amountIn} ${result.tokenIn} → ${result.amountOut} ${result.tokenOut} on vLitePay`,
        shareUrl: arcTxUrl(result.txHash),
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  // Percent shortcuts round DOWN to the token's decimals so they never exceed the balance.
  function setPercentOfBalance(pct: number) {
    const factor = 10 ** decimals;
    const value = Math.floor(balance * pct * factor) / factor;
    setAmount(String(value));
    reset();
  }

  function selectFromToken(t: AppKitSwapToken) {
    setPicker(null);
    setFromToken(t);
    if (t === toToken) {
      const fallback = APPKIT_SWAP_TOKENS.find((x) => x !== t)!;
      setToToken(fallback);
    }
    setAmount("");
    reset();
  }

  function selectToToken(t: AppKitSwapToken) {
    setPicker(null);
    if (t === fromToken) return;
    setToToken(t);
    reset();
  }

  function flipDirection() {
    const prevFrom = fromToken;
    setFromToken(toToken);
    setToToken(prevFrom);
    setAmount("");
    reset();
  }

  async function handleGetQuote() {
    if (!canQuote) return;
    await getQuote(fromToken, toToken, numericAmount.toFixed(decimals));
  }

  async function handleConfirm() {
    await executeSwap(fromToken, toToken, numericAmount.toFixed(decimals));
  }

  // --- Success receipt (explorer link / transaction row only when the kit gave a hash) ---
  if (result) {
    // Hash → "View on Arc Explorer" + a shareable link, built exactly like Send's and Earn's receipts. No hash → the success receipt
    // simply has no explorer link (it is never turned into a failure). No fee line either way.
    const explorerLink = arcTxUrl(result.txHash);
    return (
      <ReceiptCard
        status="success"
        title="Swapped!"
        rows={[
          { label: "You paid", value: `${result.amountIn} ${result.tokenIn}` },
          { label: "You received", value: `${result.amountOut} ${result.tokenOut}` },
          ...(result.txHash ? [{ label: "Transaction", value: result.txHash, mono: true }] : [{ label: "Status", value: "Confirmed" }]),
        ]}
        explorerUrl={explorerLink}
        explorerLabel="View on Arc Explorer"
        shareTitle="vLitePay swap"
        shareText={`Swapped ${result.amountIn} ${result.tokenIn} → ${result.amountOut} ${result.tokenOut} on vLitePay`}
        shareUrl={explorerLink}
        onDone={() => { reset(); setAmount(""); }}
        doneLabel="Swap again"
      />
    );
  }

  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  function renderTokenPill(side: "from" | "to") {
    const token = side === "from" ? fromToken : toToken;
    const ref = side === "from" ? fromPickerRef : toPickerRef;
    return (
      <div ref={ref} className="relative shrink-0">
        <div className="flex items-center gap-2 rounded-2xl border border-black/10 dark:border-white/15 bg-surface-light-glass dark:bg-transparent backdrop-blur-lg dark:backdrop-blur-none pl-2.5 pr-1.5 py-2">
          <TokenIcon symbol={token} size={28} />
          <span className="font-semibold">{token}</span>
          <button
            type="button"
            onClick={() => setPicker(picker === side ? null : side)}
            aria-label={side === "from" ? "Select token to pay with" : "Select token to receive"}
            aria-expanded={picker === side}
            className="p-1 text-ink-muted"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        {picker === side && (
          <div className="menu-panel absolute right-0 top-full mt-2 z-30 w-44 p-1 space-y-0.5">
            {APPKIT_SWAP_TOKENS.map((t) => {
              const disabled = side === "to" && t === fromToken;
              return (
                <button
                  key={t}
                  type="button"
                  disabled={disabled}
                  onClick={() => (side === "from" ? selectFromToken(t) : selectToToken(t))}
                  className={
                    "w-full rounded-xl px-3 py-2 flex items-center gap-2 text-sm font-semibold text-left transition-colors disabled:opacity-30 disabled:cursor-not-allowed " +
                    (token === t ? "bg-vlite-navy-light text-white" : "hover:bg-black/5 dark:hover:bg-white/10")
                  }
                >
                  <TokenIcon symbol={t} size={20} />
                  {t}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!available && (
        <div className="rounded-2xl bg-white/40 dark:bg-white/5 p-3 text-sm flex gap-2 items-start">
          <Info size={16} className="shrink-0 mt-0.5 text-ink-muted" />
          <p className="text-ink-muted">Connect a wallet to swap.</p>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {/* You pay */}
        <div className={cardClass + (picker === "from" ? " z-20" : "")}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-ink-muted">You pay</span>
            <span className="text-xs text-ink-muted stat-mono text-right">
              Balance: {formatTokenAmount(balance, fromToken)} {fromToken}
            </span>
          </div>

          <div className="flex gap-2 mt-3">
            {([["25%", 0.25], ["50%", 0.5], ["MAX", 1]] as const).map(([label, pct]) => (
              <button
                key={label}
                type="button"
                disabled={!available}
                onClick={() => (pct === 1 ? (setAmount(String(balance)), reset()) : setPercentOfBalance(pct))}
                className="rounded-full border border-vlite-purple/40 dark:border-vlite-cyan/40 px-3.5 py-1 text-xs font-semibold text-vlite-purple dark:text-vlite-cyan disabled:opacity-50"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 mt-4">
            <input
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                reset();
              }}
              disabled={!available}
              placeholder="0.00"
              className="min-w-0 flex-1 stat-mono text-3xl font-bold bg-transparent outline-none disabled:opacity-50"
            />
            {renderTokenPill("from")}
          </div>
        </div>

        {/* Round swap button between the cards */}
        <div className="relative h-0 z-10">
          <button
            type="button"
            onClick={flipDirection}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-10 w-10 rounded-full glass-panel-flush flex items-center justify-center text-ink-muted hover:text-vlite-purple transition-colors"
            aria-label="Flip swap direction"
          >
            <ArrowDownUp size={18} />
          </button>
        </div>

        {/* You receive */}
        <div className={cardClass + (picker === "to" ? " z-20" : "")}>
          <span className="text-sm text-ink-muted">You receive</span>
          <div className="flex items-center justify-between gap-3 mt-4">
            <span className="min-w-0 flex-1 truncate stat-mono text-3xl font-bold">
              {quotedToAmount !== null ? formatTokenAmount(quotedToAmount, toToken) : "—"}
            </span>
            {renderTokenPill("to")}
          </div>
        </div>
      </div>

      {quote && (
        <div className="rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] px-4 text-sm divide-y divide-black/10 dark:divide-white/10">
          <div className="flex justify-between py-3">
            <span className="text-ink-muted">Minimum received</span>
            <span className="stat-mono">
              {quote.stopLimit.amount} {quote.stopLimit.token}
            </span>
          </div>
          {quote.fees.map((fee, i) => (
            <div className="flex justify-between py-3" key={i}>
              <span className="text-ink-muted capitalize">{fee.type} fee</span>
              <span className="stat-mono">
                {fee.amount} {fee.token}
              </span>
            </div>
          ))}
        </div>
      )}

      {renderSwapError()}

      {!quote ? (
        <button onClick={handleGetQuote} disabled={!canQuote || quoting} className="btn-vlite-primary w-full">
          {quoting ? "Getting quote…" : "Get quote"}
        </button>
      ) : (
        <button onClick={handleConfirm} disabled={swapping} className="btn-vlite-primary w-full">
          {swapping ? (
            <>
              <Loader2 size={16} className="animate-spin" />
              Confirming swap…
            </>
          ) : (
            "Confirm swap"
          )}
        </button>
      )}
    </div>
  );
}
