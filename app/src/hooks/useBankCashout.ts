"use client";

import { useState } from "react";
import { isAddress } from "viem";
import { useWriteContract, usePublicClient } from "wagmi";
import { erc20AllowanceAbi } from "@/lib/abi/p2pEscrow";
import { TOKENS } from "@/lib/constants";
import { waitForReceiptRobust, ReceiptRevertedError, ReceiptTimeoutError } from "@/lib/waitForReceipt";
import { describeCircleWriteError } from "@/lib/circleErrors";
import { useBankPayoutStore } from "@/store/useBankPayoutStore";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

/** How far the server's quote may differ from what the screen showed before we refuse to move any USDC. */
const MAX_QUOTE_DRIFT = 0.01;

export interface BankCashoutInput {
  ngnAmount: number;
  /** The USDC amount the screen is showing as leaving the wallet. */
  displayedGrossUsdc: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  wallet: string;
}

export interface BankCashoutResult {
  hash: `0x${string}`;
  reference: string;
  /** "success" = Nomba reports the transfer done. "pending" = accepted, not yet final. */
  status: "success" | "pending";
  /** What actually left the wallet, as a display number. */
  usdcPaid: number;
  /** Nomba's full response, exactly as the backend returned it. */
  nomba: unknown;
}

/**
 * Arc bank cash-out: (1) ask the server what it will accept AND where to send it (its treasury, from its env), before any
 * USDC moves; (2) ONE plain ERC20 USDC transfer from the user's Arc wallet to that treasury; (3) tell the backend, which
 * verifies the credit on-chain and only then calls Nomba. No contract change, no approve step. Once USDC has left, a
 * failure is never reversed automatically — the user gets the reason plus the tx hash, and the backend logs it.
 */
export function useBankCashout() {
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const addPayoutRecord = useBankPayoutStore((s) => s.add);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "quoting" | "paying" | "confirming">("idle");

  async function cashout(input: BankCashoutInput): Promise<BankCashoutResult | null> {
    setBusy(true);
    setError(null);
    let hash: `0x${string}` | null = null;
    try {
      // 1. Pre-flight: the server's own rate, required amount and treasury, while nothing has left the wallet.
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
      if (typeof q?.treasury !== "string" || !isAddress(q.treasury)) {
        setError("The treasury address isn't configured. Nothing was charged.");
        return null;
      }
      const treasury = q.treasury as `0x${string}`;
      const required = BigInt(q.requiredTokenAmount);
      const requiredDisplay = Number(required) / 10 ** TOKENS.USDC.decimals;
      if (input.displayedGrossUsdc <= 0 || Math.abs(requiredDisplay - input.displayedGrossUsdc) / input.displayedGrossUsdc > MAX_QUOTE_DRIFT) {
        setError("The rate moved while you were reviewing. Nothing was charged — please check the amount and try again.");
        return null;
      }

      // 2. The USDC leaves the Arc wallet for the treasury.
      setStep("paying");
      hash = await writeContractAsync({
        address: TOKENS.USDC.address,
        abi: erc20AllowanceAbi,
        functionName: "transfer",
        args: [treasury, required],
      });
      await waitForReceiptRobust(publicClient, hash);

      // 3. Backend verifies the credit on-chain, then (only then) calls Nomba.
      setStep("confirming");
      const res = await fetch(`${BACKEND_URL}/bank/cashout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ngnAmount: input.ngnAmount,
          bankCode: input.bankCode,
          bankName: input.bankName,
          accountNumber: input.accountNumber,
          accountName: input.accountName,
          wallet: input.wallet,
          vlitePayTxHash: hash,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || (body?.status !== "success" && body?.status !== "pending") || typeof body?.reference !== "string") {
        // USDC has already left: show the reason and the tx hash, never reverse automatically.
        setError(
          `${body?.error || "The payout could not be confirmed."} Your USDC reached the vLitePay treasury — contact support with tx ${hash}${
            body?.reference ? ` and reference ${body.reference}` : ""
          }.`
        );
        return null;
      }

      const result: BankCashoutResult = {
        hash,
        reference: body.reference,
        status: body.status,
        usdcPaid: requiredDisplay,
        nomba: body.nomba ?? null,
      };
      addPayoutRecord({
        reference: result.reference,
        txHash: hash,
        wallet: input.wallet,
        ngnAmount: input.ngnAmount,
        usdcPaid: requiredDisplay,
        bank: { name: input.bankName, code: input.bankCode, accountNumber: input.accountNumber, accountName: input.accountName },
        status: result.status,
        nomba: result.nomba,
        createdAt: Date.now(),
      });
      return result;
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
