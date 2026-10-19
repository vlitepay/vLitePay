"use client";

import { useState } from "react";
import { useWriteContract, usePublicClient } from "wagmi";
import { decodeEventLog } from "viem";
import { CONTRACTS, TOKENS, TokenSymbol } from "@/lib/constants";
import { p2pEscrowAbi, erc20AllowanceAbi } from "@/lib/abi/p2pEscrow";
import { waitForReceiptRobust, ReceiptRevertedError, ReceiptTimeoutError } from "@/lib/waitForReceipt";
import { CircleSessionExpiredError, looksLikeRealNetworkError, hasHardAuthMarker, looksLikeBareRpcWrapper, isUserRejection, readableErrorMessage, CANCELLED_MESSAGE } from "@/lib/circleErrors";

/**
 * P2P-specific error text for offer accept / fiat sent / release / cancel /
 * dispute. It decides every message itself and no longer falls through to
 * the shared describeCircleWriteError (which treats a bare "unauthorized"
 * or viem's generic "unknown RPC error" as a dead session). For a reverted
 * contract call the underlying message is viem's full formatted blob
 * (Request Arguments, Contract Call, Docs link, Version), which is what
 * used to leak onto the P2P screens — the cases below turn the known ones
 * into one short line. Scoped to this hook only; circleErrors.ts (shared
 * with Send/Swap/Earn) is untouched.
 *
 * "Own offer / merchant cannot take" isn't handled here: it's caught
 * client-side before any transaction (the offer page's `isOwnOffer` check
 * disables the button and shows "This is your offer").
 */
/** The error plus every `.cause` under it (wagmi/viem wrap the real rejection), bounded in case something cycles. */
function causeChain(err: unknown, depth = 0): unknown[] {
  if (err === null || err === undefined || depth > 6) return [];
  return [err, ...causeChain((err as any)?.cause, depth + 1)];
}

function messageOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && typeof (err as any).message === "string") return (err as any).message;
  return String(err ?? "");
}

function describeP2PActionError(err: unknown): string {
  const chain = causeChain(err);
  const message = messageOf(err);
  const text = chain.map(messageOf).join(" | ").toLowerCase();

  if (isUserRejection(err)) {
    return CANCELLED_MESSAGE;
  }

  // "Session expired" only when the Circle session is actually dead: the connector's own CircleSessionExpiredError (thrown only
  // after it already refreshed and retried once). A deviceId / 155104 / "unauthorized" message, or viem's generic "unknown RPC
  // error", is NOT proof of that — it reads "Couldn't complete this step. Try again." below instead.
  const sessionDead = chain.some((e) => e instanceof CircleSessionExpiredError);
  if (sessionDead) return "Session expired. Sign in again.";

  if (text.includes("insufficient funds") || text.includes("insufficient balance") || text.includes("transfer amount exceeds")) {
    return "Not enough balance.";
  }
  // The contract's own range check (AmountOutOfRange) — above the max or below the min. The offer page names the max case up front.
  if (text.includes("amountoutofrange")) {
    return "Amount is outside this offer's limits.";
  }
  // A failed token pull on lock. Nobody is asked to re-approve an offer that's already posted — one confirm on the lock is all this
  // flow asks for — so this stays neutral instead of pointing at an allowance.
  if (text.includes("allowance")) {
    return "Couldn't lock this trade. Try again in a moment.";
  }
  // A real network/RPC failure wins first; viem's bare "unknown RPC error" wrapper is checked only AFTER the auth cases below,
  // because viem puts that text on every provider rejection — including a stale-token one.
  if (looksLikeRealNetworkError(err)) {
    return "Network busy. Try again.";
  }
  // Looks like a stale token but never reached the connector's "session is dead" verdict — don't claim it is.
  if (hasHardAuthMarker(err) || /device ?id/.test(text)) {
    return "Couldn't complete this step. Try again.";
  }
  if (looksLikeBareRpcWrapper(err)) {
    return "Network busy. Try again.";
  }

  return readableErrorMessage(err) || message || "Couldn't complete this step.";
}

/**
 * Centralizes every P2PEscrow write call the trading UI needs. Each action
 * returns a promise that resolves once the transaction is mined, and tracks
 * busy/confirming/error state so components can disable buttons + show
 * spinners without duplicating try/catch boilerplate everywhere.
 *
 * `confirming` flips true right after the wallet hands back a hash (the
 * popup has closed) and stays true until waitForReceiptRobust actually
 * confirms it on-chain — components can use it to show a "Confirming
 * on-chain…" state distinct from "waiting on the wallet".
 */
export function useEscrowActions() {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * `actionName` is additive, purely for consumers that call more than one
   * of this hook's actions from the SAME hook instance (see
   * app/p2p/trade/[id]/page.tsx, which calls markFiatSent/releaseFunds/
   * cancelTrade all from one useEscrowActions() call) and need each
   * button's busy/confirming text isolated to its own action rather than
   * all three lighting up together. Consumers that don't pass it (or that
   * each call their own separate useEscrowActions() instance, like
   * DisputeModal/RatingModal already do) are completely unaffected — busy/
   * confirming/error behave exactly as before.
   */
  async function run<T>(fn: () => Promise<T>, actionName?: string): Promise<T | null> {
    setBusy(true);
    setBusyAction(actionName ?? null);
    setError(null);
    try {
      return await fn();
    } catch (err: any) {
      if (err instanceof ReceiptRevertedError) {
        setError("Transaction reverted on-chain — no funds were moved.");
      } else if (err instanceof ReceiptTimeoutError) {
        setError(err.message);
      } else {
        setError(describeP2PActionError(err));
      }
      return null;
    } finally {
      setBusy(false);
      setBusyAction(null);
      setConfirming(false);
    }
  }

  /** Confirms `hash` on-chain via the robust poller, toggling `confirming` around the wait. */
  async function confirm(hash: `0x${string}`) {
    setConfirming(true);
    try {
      return await waitForReceiptRobust(publicClient, hash);
    } finally {
      setConfirming(false);
    }
  }

  /** Approves the escrow contract to pull `amount` (smallest units) of `tokenSymbol`, then waits for confirmation. */
  async function approveToken(tokenSymbol: TokenSymbol, amount: bigint) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: TOKENS[tokenSymbol].address,
        abi: erc20AllowanceAbi,
        functionName: "approve",
        args: [CONTRACTS.p2pEscrow, amount],
      });
      await confirm(hash);
      return hash;
    });
  }

  /**
   * Accepts an offer, locking `amount` (smallest units) in escrow.
   * Assumes allowance is already sufficient for the party whose funds get pulled.
   * Returns the new tradeId parsed from the TradeLocked event, plus the tx hash.
   * The tradeId is only ever returned once the receipt is confirmed —
   * callers (e.g. app/p2p/offer/[id]/page.tsx setting activeTradeId) should
   * treat a non-null tradeId here as proof of on-chain success, not just a
   * submitted transaction.
   */
  async function acceptOffer(offerId: bigint, amount: bigint, fiatAmount: bigint, useAlternateTimer: boolean) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "acceptOffer",
        args: [offerId, amount, fiatAmount, useAlternateTimer],
      });
      const receipt = await confirm(hash);

      let tradeId: bigint | null = null;
      for (const log of receipt?.logs ?? []) {
        try {
          const decoded = decodeEventLog({ abi: p2pEscrowAbi, data: log.data, topics: log.topics, eventName: "TradeLocked" });
          tradeId = decoded.args.tradeId as bigint;
          break;
        } catch {
          // not the event we're looking for — keep scanning
        }
      }

      return { hash, tradeId };
    });
  }

  async function markFiatSent(tradeId: bigint) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "markFiatSent",
        args: [tradeId],
      });
      await confirm(hash);
      return hash;
    }, "markFiatSent");
  }

  async function releaseFunds(tradeId: bigint) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "releaseFunds",
        args: [tradeId],
      });
      await confirm(hash);
      return hash;
    }, "releaseFunds");
  }

  async function cancelTrade(tradeId: bigint) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "cancelTrade",
        args: [tradeId],
      });
      await confirm(hash);
      return hash;
    }, "cancelTrade");
  }

  async function raiseDispute(tradeId: bigint, evidenceURI: string) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "raiseDispute",
        args: [tradeId, evidenceURI],
      });
      await confirm(hash);
      return hash;
    });
  }

  async function rateTrade(tradeId: bigint, stars: number, comment: string) {
    return run(async () => {
      const hash = await writeContractAsync({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "rateTrade",
        args: [tradeId, stars, comment],
      });
      await confirm(hash);
      return hash;
    });
  }

  return {
    busy,
    busyAction,
    confirming,
    error,
    approveToken,
    acceptOffer,
    markFiatSent,
    releaseFunds,
    cancelTrade,
    raiseDispute,
    rateTrade,
  };
}
