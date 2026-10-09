"use client";

import { useState } from "react";
import { useWriteContract, usePublicClient } from "wagmi";
import { erc20AllowanceAbi } from "@/lib/abi/p2pEscrow";
import { TOKENS } from "@/lib/constants";
import { useTreasuryAddress } from "./useTreasuryAddress";
import { waitForReceiptRobust, ReceiptRevertedError, ReceiptTimeoutError } from "@/lib/waitForReceipt";
import { describeCircleWriteError } from "@/lib/circleErrors";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

/** How far the server's quote may differ from what the screen showed before we refuse to move any USDC. */
const MAX_QUOTE_DRIFT = 0.01;

export interface BankCashoutInput {
  ngnAmount: number;
  /** The USDC amount the screen is showing as leaving the wallet. */
  displayedGrossUsdc: number;
  bankCode: string;
  accountNumber: string;
  wallet: string;
}

export interface BankCashoutResult {
  hash: `0x${string}`;
  reference: string;
  /** "success" = the provider confirmed the payout. "pending" = accepted, not yet confirmed. */
  status: "success" | "pending";
  /** What actually left the wallet, as a display number. */
  usdcPaid: number;
}

/**
 * Bank cash-out: (1) ask the server what it will accept, BEFORE any USDC
 * moves; (2) ONE plain ERC20 USDC transfer to the treasury; (3) tell the
 * backend, which verifies that transfer on-chain and only then calls the
 * payout provider. Same mechanism as useAirtimePurchase — no contract
 * change, no approve step. Nothing here ever reports a payout as done on
 * its own: the result is only what the backend returned.
 */
export function useBankCashout() {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const { treasury } = useTreasuryAddress();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "quoting" | "paying" | "confirming">("idle");

  async function cashout(input: BankCashoutInput): Promise<BankCashoutResult | null> {
    if (!treasury) {
      setError("Treasury address not loaded yet — try again in a moment.");
      return null;
    }

    setBusy(true);
    setError(null);
    let hash: `0x${string}` | null = null;
    try {
      // 1. Pre-flight: the server's own rate and required amount, while nothing has left the wallet.
      setStep("quoting");
      const qRes = await fetch(`${BACKEND_URL}/bank/quote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ngnAmount: input.ngnAmount }),
      });
      const q = await qRes.json().catch(() => ({}));
      if (!qRes.ok || typeof q?.requiredTokenAmount !== "string") {
        setError(q?.error || "Could not get a quote. Nothing was charged.");
        return null;
      }
      const required = BigInt(q.requiredTokenAmount);
      const requiredDisplay = Number(required) / 10 ** TOKENS.USDC.decimals;
      if (input.displayedGrossUsdc <= 0 || Math.abs(requiredDisplay - input.displayedGrossUsdc) / input.displayedGrossUsdc > MAX_QUOTE_DRIFT) {
        setError("The rate moved while you were reviewing. Nothing was charged — please check the amount and try again.");
        return null;
      }

      // 2. The USDC leaves the wallet for the treasury.
      setStep("paying");
      hash = await writeContractAsync({
        address: TOKENS.USDC.address,
        abi: erc20AllowanceAbi,
        functionName: "transfer",
        args: [treasury, required],
      });
      await waitForReceiptRobust(publicClient, hash);

      // 3. Backend verifies the credit on-chain, then (only then) calls the provider.
      setStep("confirming");
      const res = await fetch(`${BACKEND_URL}/bank/cashout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ngnAmount: input.ngnAmount,
          bankCode: input.bankCode,
          accountNumber: input.accountNumber,
          wallet: input.wallet,
          vlitePayTxHash: hash,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || (body?.status !== "success" && body?.status !== "pending") || typeof body?.reference !== "string") {
        setError(
          `${body?.error || "The payout could not be confirmed."} Your USDC reached the vLitePay treasury — contact support with tx ${hash}${
            body?.reference ? ` and reference ${body.reference}` : ""
          }.`
        );
        return null;
      }

      return { hash, reference: body.reference, status: body.status, usdcPaid: requiredDisplay };
    } catch (err: any) {
      if (err instanceof ReceiptRevertedError) {
        setError("Transaction reverted on-chain — no funds were charged.");
      } else if (err instanceof ReceiptTimeoutError) {
        setError(err.message);
      } else if (hash) {
        setError(`Something went wrong after your USDC was sent. Contact support with tx ${hash}.`);
      } else {
        setError(describeCircleWriteError(err, "Bank cash-out failed"));
      }
      return null;
    } finally {
      setBusy(false);
      setStep("idle");
    }
  }

  return { cashout, busy, error, step };
}
