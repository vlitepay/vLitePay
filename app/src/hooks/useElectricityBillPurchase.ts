"use client";

import { useState } from "react";
import { useWriteContract, usePublicClient } from "wagmi";
import { erc20AllowanceAbi } from "@/lib/abi/p2pEscrow";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { useTreasuryAddress } from "./useTreasuryAddress";
import { waitForReceiptRobust, ReceiptRevertedError, ReceiptTimeoutError } from "@/lib/waitForReceipt";
import { describeCircleWriteError } from "@/lib/circleErrors";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

export interface ElectricityBillPurchaseInput {
  tokenSymbol: TokenSymbol;
  tokenAmount: bigint; // total charged — no fee line for electricity
  billerId: number;
  amount: number; // USD amount Reloadly pays the biller (useLocalAmount=false)
  subscriberAccountNumber: string; // meter/account number
}

export interface ElectricityBillPurchaseResult {
  hash: `0x${string}`;
  transactionId: string | null;
  status: string | null;
}

/**
 * Same dedicated payment flow as useTvBillPurchase.ts: ONE direct ERC20
 * `transfer` straight to the treasury address (no approve/transferFrom, no
 * separate fee transaction — electricity has no fee line either), then the
 * backend verifies that transaction on-chain before ever calling Reloadly
 * (see backend/src/routes/reloadly.ts's POST /electricity/pay). No new
 * contract — same treasury transfer/verification mechanism as TV/airtime,
 * just posted to a different backend route.
 */
export function useElectricityBillPurchase() {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const { treasury } = useTreasuryAddress();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "paying" | "confirming" | "done">("idle");

  async function purchase(input: ElectricityBillPurchaseInput): Promise<ElectricityBillPurchaseResult | null> {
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
      const res = await fetch(`${BACKEND_URL}/airtime/electricity/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billerId: input.billerId,
          subscriberAccountNumber: input.subscriberAccountNumber,
          amount: input.amount,
          tokenSymbol: input.tokenSymbol,
          tokenAmount: input.tokenAmount.toString(),
          vlitePayTxHash: hash,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          body?.error
            ? `${body.error} (payment confirmed on-chain — contact support with tx ${hash} if this persists)`
            : "Payment confirmed on-chain, but the electricity bill payment request failed. Contact support with tx " + hash
        );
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
        setError(describeCircleWriteError(err, "Electricity bill payment failed"));
      }
      return null;
    } finally {
      setBusy(false);
    }
  }

  return { purchase, busy, error, step };
}
