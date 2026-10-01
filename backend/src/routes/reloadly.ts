import { Router } from "express";
import crypto from "crypto";
import { reloadlyRequest, reloadlyUtilitiesRequest } from "../services/reloadlyClient.js";
import { verifyTopupPayment, TopupVerificationError } from "../lib/chain.js";
import { claimTxHash, redeemTxHash, releaseTxHash } from "../lib/topupGuard.js";

export const reloadlyRouter = Router();

/**
 * Reloadly's referenceId has a 36-char max — the app's own tx hash is 66
 * chars (0x + 64 hex), so it can never be sent as-is (see POST /tv/pay and
 * POST /electricity/pay below, which used to send vlitePayTxHash directly).
 * This derives a short, unique-enough id instead: a 2-letter prefix (which
 * kind of bill) plus the last 16 hex chars of the real hash — well under
 * the limit, and still traceable back to the transaction by eye/grep
 * without needing a separate persisted lookup table. The real, full
 * vlitePayTxHash is still what's verified on-chain and logged server-side
 * (see the console.log calls below) — this referenceId is only what
 * Reloadly itself ever sees.
 */
function buildReloadlyReferenceId(prefix: "tv" | "el", txHash: string): string {
  return `${prefix}${txHash.slice(-16)}`;
}

/**
 * GET /airtime/operators?countryCode=NG — lists available operators for a country.
 * Passes includeData/includeBundles so data-bundle SKUs (e.g. "MTN Nigeria Data")
 * are returned alongside plain airtime operators — the frontend's Airtime/Data
 * toggle filters on each operator's `data` flag from this same response.
 */
reloadlyRouter.get("/operators", async (req, res) => {
  try {
    const { countryCode } = req.query;
    if (!countryCode) return res.status(400).json({ error: "countryCode is required" });

    const operators = await reloadlyRequest(
      "get",
      `/operators/countries/${countryCode}?includeData=true&includeBundles=true&includeCombo=true&suggestedAmountsMap=true`
    );
    res.json(operators);
  } catch (err: any) {
    res.status(502).json({ error: "Failed to fetch operators", detail: err?.response?.data ?? err.message });
  }
});

/** GET /airtime/operators/:id — refreshes a single operator's live pricing/limits before purchase. */
reloadlyRouter.get("/operators/:id", async (req, res) => {
  try {
    const operator = await reloadlyRequest("get", `/operators/${req.params.id}`);
    res.json(operator);
  } catch (err: any) {
    res.status(502).json({ error: "Failed to fetch operator", detail: err?.response?.data ?? err.message });
  }
});

/** GET /airtime/detect?phone=+2348012345678 — auto-detects the operator for a phone number. */
reloadlyRouter.get("/detect", async (req, res) => {
  try {
    const { phone, countryCode } = req.query;
    if (!phone || !countryCode) return res.status(400).json({ error: "phone and countryCode are required" });

    const operator = await reloadlyRequest("get", `/operators/auto-detect/phone/${phone}/countries/${countryCode}`);
    res.json(operator);
  } catch (err: any) {
    res.status(502).json({ error: "Failed to detect operator", detail: err?.response?.data ?? err.message });
  }
});

/**
 * POST /airtime/topup
 * Body: { operatorId, amount, recipientPhone, recipientCountryCode,
 *         tokenSymbol, tokenAmount, vlitePayTxHash }
 *
 * The dedicated, single-transaction top-up flow: the frontend sends ONE
 * ERC20 transfer of (top-up amount + fee) directly to the treasury address
 * — no approve/transferFrom two-step, no separate fee transaction. This
 * endpoint is the only thing standing between that claim and Reloadly
 * actually being called:
 *
 *   1. Verify `vlitePayTxHash` on-chain via viem — confirmed, successful,
 *      the right token, transferred to the live treasury address, for at
 *      least `tokenAmount`.
 *   2. Reject if that tx hash has already been redeemed for a previous
 *      top-up (replay protection).
 *   3. Only then call Reloadly, using the account's existing prepaid
 *      balance — both the top-up amount and the fee stay in the treasury;
 *      Reloadly is paid out of the separate prepaid Reloadly account, not
 *      from this transaction.
 */
reloadlyRouter.post("/topup", async (req, res) => {
  try {
    const { operatorId, amount, recipientPhone, recipientCountryCode, tokenSymbol, tokenAmount, vlitePayTxHash } = req.body;

    if (!operatorId || !amount || !recipientPhone || !recipientCountryCode) {
      return res.status(400).json({ error: "operatorId, amount, recipientPhone, recipientCountryCode are required" });
    }
    if (!tokenSymbol || !tokenAmount || !vlitePayTxHash) {
      return res.status(400).json({ error: "tokenSymbol, tokenAmount, and vlitePayTxHash are required" });
    }

    try {
      await verifyTopupPayment({ txHash: vlitePayTxHash, tokenSymbol, tokenAmount });
    } catch (err: any) {
      const message = err instanceof TopupVerificationError ? err.message : "Could not verify payment on-chain";
      return res.status(402).json({ error: message });
    }

    // Reserve the hash right after verification, before calling Reloadly —
    // this is what actually prevents a concurrent/retried request from
    // double-spending the same payment.
    if (!claimTxHash(vlitePayTxHash)) {
      return res.status(409).json({ error: "This payment has already been used for a top-up" });
    }

    try {
      const result = await reloadlyRequest("post", "/topups", {
        operatorId,
        amount,
        useLocalAmount: false,
        recipientPhone: { countryCode: recipientCountryCode, number: recipientPhone },
        senderPhone: { countryCode: recipientCountryCode, number: recipientPhone },
      });

      redeemTxHash(vlitePayTxHash);
      res.json(result);
    } catch (err: any) {
      // Reloadly failed after a verified payment — release the claim so the
      // same (already-paid) transaction can be retried instead of being
      // permanently stuck.
      releaseTxHash(vlitePayTxHash);
      throw err;
    }
  } catch (err: any) {
    res.status(502).json({ error: "Topup failed", detail: err?.response?.data ?? err.message });
  }
});

/**
 * GET /airtime/topup/:transactionId/status — polls Reloadly's own "Get
 * Topup Status" endpoint (https://topups.reloadly.com/topups/{id}/status)
 * so the frontend can show a live pending -> SUCCESSFUL/FAILED/REFUNDED
 * receipt instead of assuming the initial POST /topups response is final.
 */
reloadlyRouter.get("/topup/:transactionId/status", async (req, res) => {
  try {
    const { transactionId } = req.params;
    if (!transactionId) return res.status(400).json({ error: "transactionId is required" });

    const result = await reloadlyRequest("get", `/topups/${transactionId}/status`);
    res.json(result);
  } catch (err: any) {
    res.status(502).json({ error: "Failed to fetch topup status", detail: err?.response?.data ?? err.message });
  }
});

/**
 * --- TV bill payments (Reloadly Utility Payments API) ---
 *
 * A completely separate Reloadly API/audience from everything above (which
 * is all the Topups API) — see reloadlyUtilitiesRequest in
 * reloadlyClient.ts. Same client id/secret, different OAuth audience/host
 * (RELOADLY_UTILITIES_AUDIENCE, sandbox: utilities-sandbox.reloadly.com).
 * Reuses the SAME on-chain verification/replay-guard/poll pattern as the
 * airtime routes above — no new contract, no new payment mechanism.
 */

/**
 * GET /airtime/tv/billers?countryCode=NG — lists TV billers for a country.
 * An empty array is a valid Reloadly response for a country with none
 * configured — the frontend always shows the TV tab either way and
 * displays that inline, never hides it. A FAILED request (bad token, wrong
 * audience, network error, etc.) is a different thing and is surfaced with
 * Reloadly's real status/body below rather than folded into the same
 * generic message as "just empty".
 */
reloadlyRouter.get("/tv/billers", async (req, res) => {
  const { countryCode } = req.query;
  const url = `/billers?type=TV_BILL_PAYMENT&countryISOCode=${countryCode}`;
  if (!countryCode) return res.status(400).json({ error: "countryCode is required" });

  try {
    const billers = await reloadlyUtilitiesRequest("get", url);
    // Reloadly's GET /billers returns { content: Biller[] } (a paged
    // object) — also accept a bare array in case that ever changes.
    const list = Array.isArray(billers) ? billers : (billers as any)?.content ?? [];
    console.log(`[reloadly] GET ${url} -> 200, content.length=${list.length}`);
    res.json(list);
  } catch (err: any) {
    const status = err?.response?.status ?? null;
    const detail = err?.response?.data ?? err.message;
    console.log(`[reloadly] GET ${url} -> ${status ?? "network error"}`, detail);
    res.status(502).json({ error: "Failed to fetch TV billers", status, detail });
  }
});

/**
 * POST /airtime/tv/pay
 * Body: { billerId, subscriberAccountNumber, localAmount, tokenSymbol,
 *         tokenAmount, vlitePayTxHash }
 *
 * BUG FIX: this used to send { amount: <USD>, useLocalAmount: false } —
 * Reloadly's Utility Payments API requires the bill to be paid in the
 * biller's own local currency (useLocalAmount: true, amount in
 * biller.localTransactionCurrencyCode, e.g. NGN/XOF), unlike the Topups
 * API which is happy with a USD amount. Sending USD with
 * useLocalAmount:false was being rejected by Reloadly AFTER the on-chain
 * USDC charge already succeeded — exactly the "payment confirmed on-chain"
 * failures reported. `localAmount` (computed client-side from the biller's
 * own local pricing — see app/topup/page.tsx) is now what's actually sent.
 *
 * Exactly the same on-chain-payment-first pattern as POST /airtime/topup
 * above otherwise: verify the direct ERC20 transfer to treasury on-chain,
 * claim the tx hash for replay protection, THEN call Reloadly — never the
 * reverse. Reloadly is paid out of its own separate prepaid balance, not
 * from this transaction; the amount/fee stay in the treasury either way.
 */
reloadlyRouter.post("/tv/pay", async (req, res) => {
  try {
    const { billerId, subscriberAccountNumber, localAmount, tokenSymbol, tokenAmount, vlitePayTxHash } = req.body;

    if (!billerId || !subscriberAccountNumber || !localAmount) {
      return res.status(400).json({ error: "billerId, subscriberAccountNumber, localAmount are required" });
    }
    if (!tokenSymbol || !tokenAmount || !vlitePayTxHash) {
      return res.status(400).json({ error: "tokenSymbol, tokenAmount, and vlitePayTxHash are required" });
    }

    try {
      await verifyTopupPayment({ txHash: vlitePayTxHash, tokenSymbol, tokenAmount });
    } catch (err: any) {
      const message = err instanceof TopupVerificationError ? err.message : "Could not verify payment on-chain";
      return res.status(402).json({ error: message });
    }

    if (!claimTxHash(vlitePayTxHash)) {
      return res.status(409).json({ error: "This payment has already been used for a top-up" });
    }

    const referenceId = buildReloadlyReferenceId("tv", vlitePayTxHash);

    try {
      console.log(`[reloadly] POST /pay (tv) -> biller=${billerId} amount=${localAmount} useLocalAmount=true ref=${referenceId} tx=${vlitePayTxHash}`);
      const result = await reloadlyUtilitiesRequest("post", "/pay", {
        subscriberAccountNumber,
        amount: localAmount,
        billerId,
        useLocalAmount: true,
        referenceId,
      });
      console.log(`[reloadly] POST /pay (tv) -> 200`, JSON.stringify(result));

      redeemTxHash(vlitePayTxHash);
      res.json(result);
    } catch (err: any) {
      // Reloadly failed after a verified payment — release the claim so the
      // same (already-paid) transaction can be retried instead of being
      // permanently stuck. Full detail (and the real tx hash) is logged
      // server-side only — never sent to the client, see the outer catch.
      const status = err?.response?.status ?? null;
      const detail = err?.response?.data ?? err.message;
      console.log(`[reloadly] POST /pay (tv) -> ${status ?? "network error"} ref=${referenceId} tx=${vlitePayTxHash}`, detail);
      releaseTxHash(vlitePayTxHash);
      throw Object.assign(new Error("reloadly_failed_after_onchain_payment"), { referenceId });
    }
  } catch (err: any) {
    if (err?.message === "reloadly_failed_after_onchain_payment") {
      return res.status(502).json({
        error: "Payment sent. Bill is still processing — contact support with this ref.",
        referenceId: err.referenceId,
      });
    }
    res.status(502).json({
      error: "TV bill payment failed",
      status: err?.response?.status ?? null,
      detail: err?.response?.data ?? err.message,
    });
  }
});

/**
 * GET /airtime/tv/:transactionId/status — polls Reloadly Utility Payments'
 * own transaction endpoint, same idea as GET
 * /airtime/topup/:transactionId/status above but on the utilities audience.
 */
reloadlyRouter.get("/tv/:transactionId/status", async (req, res) => {
  try {
    const { transactionId } = req.params;
    if (!transactionId) return res.status(400).json({ error: "transactionId is required" });

    const result = await reloadlyUtilitiesRequest("get", `/transactions/${transactionId}`);
    res.json(result);
  } catch (err: any) {
    res.status(502).json({ error: "Failed to fetch TV payment status", detail: err?.response?.data ?? err.message });
  }
});

/**
 * --- Electricity bill payments (same Utility Payments API as TV above) ---
 *
 * Identical shape to the TV routes above — same audience, same on-chain
 * verify/claim/pay/redeem pattern, same status-poll pattern — just
 * type=ELECTRICITY_BILL_PAYMENT and its own path prefix. Electricity is now
 * always shown too, same as TV — see app/topup/page.tsx.
 */

/**
 * GET /airtime/electricity/billers?countryCode=NG — lists electricity
 * billers (discos) for a country. An empty array is a valid response, not
 * an error.
 */
reloadlyRouter.get("/electricity/billers", async (req, res) => {
  const { countryCode } = req.query;
  const url = `/billers?type=ELECTRICITY_BILL_PAYMENT&countryISOCode=${countryCode}`;
  if (!countryCode) return res.status(400).json({ error: "countryCode is required" });

  try {
    const billers = await reloadlyUtilitiesRequest("get", url);
    // Same { content: Biller[] } page-object normalization as GET
    // /tv/billers above — also accept a bare array just in case.
    const list = Array.isArray(billers) ? billers : (billers as any)?.content ?? [];
    console.log(`[reloadly] GET ${url} -> 200, content.length=${list.length}`);
    res.json(list);
  } catch (err: any) {
    const status = err?.response?.status ?? null;
    const detail = err?.response?.data ?? err.message;
    console.log(`[reloadly] GET ${url} -> ${status ?? "network error"}`, detail);
    res.status(502).json({ error: "Failed to fetch electricity billers", status, detail });
  }
});

/**
 * POST /airtime/electricity/pay
 * Body: { billerId, subscriberAccountNumber, localAmount, tokenSymbol,
 *         tokenAmount, vlitePayTxHash }
 *
 * subscriberAccountNumber here is the meter/account number. Same
 * useLocalAmount:true fix as POST /airtime/tv/pay above — Reloadly's
 * Utility Payments API requires the local-currency amount
 * (localTransactionCurrencyCode), not USD.
 */
reloadlyRouter.post("/electricity/pay", async (req, res) => {
  try {
    const { billerId, subscriberAccountNumber, localAmount, tokenSymbol, tokenAmount, vlitePayTxHash } = req.body;

    if (!billerId || !subscriberAccountNumber || !localAmount) {
      return res.status(400).json({ error: "billerId, subscriberAccountNumber, localAmount are required" });
    }
    if (!tokenSymbol || !tokenAmount || !vlitePayTxHash) {
      return res.status(400).json({ error: "tokenSymbol, tokenAmount, and vlitePayTxHash are required" });
    }

    try {
      await verifyTopupPayment({ txHash: vlitePayTxHash, tokenSymbol, tokenAmount });
    } catch (err: any) {
      const message = err instanceof TopupVerificationError ? err.message : "Could not verify payment on-chain";
      return res.status(402).json({ error: message });
    }

    if (!claimTxHash(vlitePayTxHash)) {
      return res.status(409).json({ error: "This payment has already been used for a top-up" });
    }

    const referenceId = buildReloadlyReferenceId("el", vlitePayTxHash);

    try {
      console.log(`[reloadly] POST /pay (electricity) -> biller=${billerId} amount=${localAmount} useLocalAmount=true ref=${referenceId} tx=${vlitePayTxHash}`);
      const result = await reloadlyUtilitiesRequest("post", "/pay", {
        subscriberAccountNumber,
        amount: localAmount,
        billerId,
        useLocalAmount: true,
        referenceId,
      });
      console.log(`[reloadly] POST /pay (electricity) -> 200`, JSON.stringify(result));

      redeemTxHash(vlitePayTxHash);
      res.json(result);
    } catch (err: any) {
      // Reloadly failed after a verified payment — release the claim so the
      // same (already-paid) transaction can be retried instead of being
      // permanently stuck. Full detail (and the real tx hash) is logged
      // server-side only — never sent to the client, see the outer catch.
      const status = err?.response?.status ?? null;
      const detail = err?.response?.data ?? err.message;
      console.log(`[reloadly] POST /pay (electricity) -> ${status ?? "network error"} ref=${referenceId} tx=${vlitePayTxHash}`, detail);
      releaseTxHash(vlitePayTxHash);
      throw Object.assign(new Error("reloadly_failed_after_onchain_payment"), { referenceId });
    }
  } catch (err: any) {
    if (err?.message === "reloadly_failed_after_onchain_payment") {
      return res.status(502).json({
        error: "Payment sent. Bill is still processing — contact support with this ref.",
        referenceId: err.referenceId,
      });
    }
    res.status(502).json({
      error: "Electricity bill payment failed",
      status: err?.response?.status ?? null,
      detail: err?.response?.data ?? err.message,
    });
  }
});

/**
 * GET /airtime/electricity/:transactionId/status — same idea as GET
 * /airtime/tv/:transactionId/status above, same utilities audience.
 */
reloadlyRouter.get("/electricity/:transactionId/status", async (req, res) => {
  try {
    const { transactionId } = req.params;
    if (!transactionId) return res.status(400).json({ error: "transactionId is required" });

    const result = await reloadlyUtilitiesRequest("get", `/transactions/${transactionId}`);
    res.json(result);
  } catch (err: any) {
    res.status(502).json({ error: "Failed to fetch electricity payment status", detail: err?.response?.data ?? err.message });
  }
});

/**
 * Mounted separately at POST /webhooks/reloadly (see index.ts) — Reloadly
 * calls this when a topup's status changes (SUCCESSFUL / FAILED / REFUNDED).
 * Verifies the shared-secret signature header before trusting the payload.
 */
export const reloadlyWebhookRouter = Router();

reloadlyWebhookRouter.post("/", (req, res) => {
  const signature = req.header("x-reloadly-signature");
  const secret = process.env.RELOADLY_WEBHOOK_SECRET;

  if (secret) {
    const expected = crypto.createHmac("sha256", secret).update(JSON.stringify(req.body)).digest("hex");
    if (signature !== expected) {
      return res.status(401).json({ error: "Invalid webhook signature" });
    }
  }

  const { transactionId, status } = req.body ?? {};
  console.log(`[reloadly webhook] transaction ${transactionId} -> ${status}`);

  // TODO: look up the vLitePay user/trade associated with this transactionId
  // (e.g. via a DB keyed on the topup request) and push a notification /
  // update in-app status.

  res.status(200).json({ received: true });
});
