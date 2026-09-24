"use client";

import { useState } from "react";
import { useWriteContract, usePublicClient } from "wagmi";
import { erc20AllowanceAbi } from "@/lib/abi/p2pEscrow";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { useTreasuryAddress } from "./useTreasuryAddress";
import { waitForReceiptRobust, ReceiptRevertedError, ReceiptTimeoutError } from "@/lib/waitForReceipt";
import { describeCircleWriteError } from "@/lib/circleErrors";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

export interface TvBillPurchaseInput {
  tokenSymbol: TokenSymbol;
  tokenAmount: bigint; // total charged — no fee line for TV
  billerId: number;
  /** Local-currency amount (biller.localTransactionCurrencyCode) Reloadly pays the biller — NOT USD. See backend/src/routes/reloadly.ts's POST /tv/pay: Reloadly's Utility Payments API requires useLocalAmount:true. */
  localAmount: number;
  subscriberAccountNumber: string;
}

export interface TvBillPurchaseResult {
  hash: `0x${string}`;
  transactionId: string | null;
  status: string | null;
}

/** Pulls a human-readable message out of the backend's { error, status, detail } shape — `detail` is Reloadly's own error body, which is what actually explains a post-payment failure, not the generic top-level `error` string alone. */
function describePayFailure(body: any, hash: string): string {
  const detail = body?.detail;
  const providerMessage =
    typeof detail === "string"
      ? detail
      : detail && typeof detail === "object" && typeof detail.message === "string"
        ? detail.message
        : detail
          ? JSON.stringify(detail)
          : null;
  const base = providerMessage || body?.error || "The TV bill payment request failed.";
  return `${base} Payment confirmed on-chain — contact support with tx ${hash} if this persists.`;
}

/**
 * Same dedicated payment flow as useAirtimePurchase.ts: ONE direct ERC20
 * `transfer` straight to the treasury address (no approve/transferFrom,
 * no separate fee transaction — TV has no fee line at all), then the
 * backend verifies that transaction on-chain before ever calling Reloadly
 * (see backend/src/routes/reloadly.ts's POST /tv/pay). No new contract —
 * this is the exact same treasury transfer/verification mechanism, just
 * posted to a different backend route for the Utility Payments API.
 */
export function useTvBillPurchase() {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const { treasury } = useTreasuryAddress();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "paying" | "confirming" | "done">("idle");

  async function purchase(input: TvBillPurchaseInput): Promise<TvBillPurchaseResult | null> {
    if (!treasury) {
      setError("Treasury address not loaded yet — try again in a moment.");
      return null;
    }

    setBusy(true);
    setError(null);
    try {
      setStep("paying");
      const hash = await writeContractAsync({
        address: TOKENS[input.tokenSymbol].address,
        abi: erc20AllowanceAbi,
        functionName: "transfer",
        args: [treasury, input.tokenAmount],
      });
      await waitForReceiptRobust(publicClient, hash);

      setStep("confirming");
      const res = await fetch(`${BACKEND_URL}/airtime/tv/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billerId: input.billerId,
          subscriberAccountNumber: input.subscriberAccountNumber,
          localAmount: input.localAmount,
          tokenSymbol: input.tokenSymbol,
          tokenAmount: input.tokenAmount.toString(),
          vlitePayTxHash: hash,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(describePayFailure(body, hash));
      }

      const payment = await res.json().catch(() => ({}));

      setStep("done");
      return {
        hash,
        transactionId: payment?.id !== undefined ? String(payment.id) : payment?.transactionId !== undefined ? String(payment.transactionId) : null,
        status: payment?.status ?? null,
      };
    } catch (err: any) {
      if (err instanceof ReceiptRevertedError) {
        setError("Transaction reverted on-chain — no funds were charged.");
      } else if (err instanceof ReceiptTimeoutError) {
        setError(err.message);
      } else {
        setError(describeCircleWriteError(err, "TV bill payment failed"));
      }
      return null;
    } finally {
      setBusy(false);
    }
  }

  return { purchase, busy, error, step };
}
