import { Router } from "express";
import axios from "axios";
import { isAddress } from "viem";
import { verifyTopupPayment, getTreasuryAddress, TopupVerificationError } from "../lib/chain.js";
import { claimTxHash, redeemTxHash, releaseTxHash } from "../lib/topupGuard.js";
import {
  getProviderConfig,
  getSenderName,
  createBankTransfer,
  ProviderRejectedError,
} from "../services/bankProviderClient.js";

export const bankRouter = Router();

/**
 * Bank cash-out v1 (NGN only — Ghana and Kenya stay off).
 *
 * Flow, same shape as the airtime/TV/electricity top-ups:
 *   1. The user's USDC leaves their Arc wallet to the ONE vLitePay treasury
 *      (frontend: a plain ERC20 transfer; no contract change).
 *   2. POST /bank/cashout verifies that transfer on-chain (lib/chain.ts),
 *      claims the tx hash (lib/topupGuard.ts), and ONLY THEN calls the
 *      payout provider (services/bankProviderClient.ts).
 *   Nothing is reported as paid unless the provider says so.
 *
 * Env (backend/.env only — never sent to the browser):
 *   NOMBA_CLIENT_ID, NOMBA_CLIENT_SECRET, NOMBA_ACCOUNT_ID — all three required for "live" (see services/bankProviderClient.ts).
 *   BANK_FEE_BPS — off-chain bank fee in basis points, default 25. Not the Send fee.
 *   Treasury: TREASURY_ADDRESS, or P2P_ESCROW_ADDRESS's treasury() — the same one airtime uses.
 *
 * Failure rules: if USDC has already reached the treasury and the payout can't proceed, it is LOGGED (logPayoutIssue) —
 * there is no automatic refund. A Nomba failure is shown to the user with Nomba's own reason; it is never reversed here.
 */

const DEFAULT_BANK_FEE_BPS = 25;

/**
 * The amount the browser quotes and the amount the server computes come
 * from two separate rate fetches. The on-chain transfer must cover the
 * server's amount minus this allowance (1%) for that drift.
 */
const RATE_TOLERANCE_BPS = 100;

const NOT_LIVE = "Bank cash-out is not live yet.";

function readFeeBps(): number {
  const raw = process.env.BANK_FEE_BPS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_BANK_FEE_BPS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : DEFAULT_BANK_FEE_BPS;
}

// --- Rate: the same two public sources the app's useExchangeRates already uses (Frankfurter NGN/USD x CoinGecko USDC/USD). ---
// No static fallback on the server: if either leg fails, there is no quote and no payout.
let cachedRate: { value: number; at: number } | null = null;
const RATE_CACHE_MS = 60_000;

async function getNgnPerUsdc(): Promise<number | null> {
  if (cachedRate && Date.now() - cachedRate.at < RATE_CACHE_MS) return cachedRate.value;
  try {
    const [fx, cg] = await Promise.all([
      axios.get("https://api.frankfurter.dev/v2/rates", { params: { base: "USD", quotes: "NGN" }, timeout: 10_000 }),
      axios.get("https://api.coingecko.com/api/v3/simple/price", { params: { ids: "usd-coin", vs_currencies: "usd" }, timeout: 10_000 }),
    ]);
    const ngnPerUsd = Array.isArray(fx.data) ? fx.data.find((r: any) => r?.quote === "NGN")?.rate : undefined;
    const usdcUsd = cg.data?.["usd-coin"]?.usd;
    const value = Number(ngnPerUsd) * Number(usdcUsd);
    if (!Number.isFinite(value) || value <= 0) return null;
    cachedRate = { value, at: Date.now() };
    return value;
  } catch {
    return null;
  }
}

/** NGN amount -> validated number (> 0, at most 2 decimals) or null. */
function parseNgn(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.abs(n * 100 - Math.round(n * 100)) < 1e-6 ? n : null;
}

/** gross = net + (net * bps / 10000), net = NGN / (NGN per USDC); rounded UP to USDC's 6 decimals. */
function requiredUsdcUnits(ngn: number, ngnPerUsdc: number, feeBps: number): bigint | null {
  const net = ngn / ngnPerUsdc;
  const gross = net + (net * feeBps) / 10_000;
  const units = Math.ceil(gross * 1e6);
  return Number.isSafeInteger(units) && units > 0 ? BigInt(units) : null;
}

const BANK_CODE_RE = /^[0-9A-Za-z]{2,10}$/;
const ACCOUNT_RE = /^\d{10}$/;

/** GET /bank/config — { feeBps, live }. `live` is true only when both provider env vars are set. Never returns the URL or key. */
bankRouter.get("/config", (_req, res) => {
  res.json({ feeBps: readFeeBps(), live: getProviderConfig() !== null });
});

/**
 * POST /bank/quote { ngnAmount } -> { ngnPerUsdc, feeBps, requiredTokenAmount, tokenSymbol }
 * Called BEFORE the user's USDC moves, so a missing rate or a not-live
 * provider is caught while nothing has left the wallet yet. The frontend
 * transfers exactly `requiredTokenAmount` (USDC smallest units, string).
 */
bankRouter.post("/quote", async (req, res) => {
  if (!getProviderConfig()) return res.status(503).json({ error: NOT_LIVE });
  const ngn = parseNgn(req.body?.ngnAmount);
  if (ngn === null) return res.status(400).json({ error: "Enter a valid NGN amount." });

  const ngnPerUsdc = await getNgnPerUsdc();
  if (ngnPerUsdc === null) return res.status(503).json({ error: "The NGN rate is unavailable right now. Try again shortly." });

  const feeBps = readFeeBps();
  const required = requiredUsdcUnits(ngn, ngnPerUsdc, feeBps);
  if (required === null) return res.status(400).json({ error: "That amount can't be quoted." });

  // Where the client must send the USDC — the same treasury the on-chain check below verifies against, so the two can't disagree.
  let treasury: string;
  try {
    treasury = await getTreasuryAddress();
  } catch {
    return res.status(503).json({ error: "The treasury address isn't configured, so cash-out can't start." });
  }

  res.json({ ngnPerUsdc, feeBps, requiredTokenAmount: required.toString(), tokenSymbol: "USDC", treasury });
});

/** Structured log for "USDC reached the treasury but the payout didn't go through" — the trail for a manual refund/retry. */
function logPayoutIssue(stage: string, details: Record<string, unknown>) {
  console.error("[bank/cashout] USDC received, payout not completed", JSON.stringify({ stage, ...details }));
}

/**
 * POST /bank/cashout
 * Body: { ngnAmount, bankCode, bankName, accountNumber, accountName, wallet, vlitePayTxHash }
 *
 * accountName is the one the user saved on the account (typed — there is no name enquiry).
 *
 * Responses: 200 { status: "success" | "pending", reference, nomba } where `nomba` is Nomba's full response. Anything
 * else is an error and nothing is reported as paid.
 */
bankRouter.post("/cashout", async (req, res) => {
  if (!getProviderConfig()) return res.status(503).json({ error: NOT_LIVE });

  const { bankCode, bankName, accountNumber, accountName, wallet, vlitePayTxHash } = req.body ?? {};
  const ngn = parseNgn(req.body?.ngnAmount);
  if (
    ngn === null ||
    typeof bankCode !== "string" || !BANK_CODE_RE.test(bankCode.trim()) ||
    typeof accountNumber !== "string" || !ACCOUNT_RE.test(accountNumber.trim()) ||
    typeof accountName !== "string" || accountName.trim() === "" || accountName.length > 120 ||
    typeof wallet !== "string" || !isAddress(wallet) ||
    typeof vlitePayTxHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(vlitePayTxHash)
  ) {
    return res.status(400).json({ error: "ngnAmount, bankCode, accountNumber, accountName, wallet and vlitePayTxHash are required and must be valid" });
  }
  const code = bankCode.trim();
  const account = accountNumber.trim();
  const name = accountName.trim();
  const logBase = { txHash: vlitePayTxHash, wallet, ngn, bankCode: code, bankName: typeof bankName === "string" ? bankName : undefined };

  // 1. What the on-chain transfer must cover, from the SERVER's own rate (never the client's).
  const ngnPerUsdc = await getNgnPerUsdc();
  if (ngnPerUsdc === null) {
    logPayoutIssue("rate-unavailable", logBase);
    return res.status(503).json({ error: "The NGN rate is unavailable right now, so this payout can't be processed yet." });
  }
  const required = requiredUsdcUnits(ngn, ngnPerUsdc, readFeeBps());
  if (required === null) return res.status(400).json({ error: "That amount can't be processed." });
  const minimum = (required * BigInt(10_000 - RATE_TOLERANCE_BPS)) / 10_000n;

  // 2. The USDC credit to the treasury must be confirmed on-chain first.
  let payer: string;
  try {
    const verified = await verifyTopupPayment({
      txHash: vlitePayTxHash as `0x${string}`,
      tokenSymbol: "USDC",
      tokenAmount: minimum.toString(),
    });
    payer = verified.payer;
  } catch (err: any) {
    const message = err instanceof TopupVerificationError ? err.message : "Could not verify payment on-chain";
    logPayoutIssue("verify-failed", { ...logBase, reason: message });
    return res.status(402).json({ error: message });
  }
  if (payer.toLowerCase() !== wallet.toLowerCase()) {
    logPayoutIssue("wrong-wallet", { ...logBase, payer });
    return res.status(403).json({ error: "This payment was made from a different wallet." });
  }

  // 3. Reserve the hash before calling Nomba so a retried/concurrent request can't pay twice.
  if (!claimTxHash(vlitePayTxHash)) {
    return res.status(409).json({ error: "This payment has already been used for a bank cash-out" });
  }

  // Unique per payout and traceable to the on-chain tx: "bk" + last 16 hex of the tx hash.
  const reference = `bk${vlitePayTxHash.slice(-16)}`;

  try {
    const { status, response } = await createBankTransfer({
      amount: ngn,
      accountNumber: account,
      accountName: name,
      bankCode: code,
      merchantTxRef: reference,
      senderName: getSenderName(),
    });
    // Store the Nomba response: logged here in full, and returned to the app, which keeps it with the receipt.
    console.info("[bank/cashout] Nomba response", JSON.stringify({ reference, txHash: vlitePayTxHash, status, response }));

    if (status === "success" || status === "pending") {
      redeemTxHash(vlitePayTxHash);
      return res.json({ status, reference, nomba: response });
    }
    if (status === "failed") {
      // Nomba says it did not pay. The USDC stays at the treasury — no automatic reversal. Free the claim so support can retry.
      releaseTxHash(vlitePayTxHash);
      logPayoutIssue("nomba-failed", { ...logBase, reference, response });
      return res.status(502).json({ error: "Nomba did not complete this payout", reference, nomba: response });
    }
    // "unknown": we can't tell whether money moved — keep the claim (no double payout) and surface it.
    logPayoutIssue("nomba-unknown-status", { ...logBase, reference, response });
    return res.status(502).json({ error: "The payout provider returned an unrecognised status", reference, nomba: response });
  } catch (err: any) {
    if (err instanceof ProviderRejectedError) {
      releaseTxHash(vlitePayTxHash);
      logPayoutIssue("nomba-rejected", { ...logBase, reference, reason: err.message, response: err.response });
      return res.status(502).json({ error: err.message || "Nomba rejected this payout", reference, nomba: err.response });
    }
    // Timeout / 5xx / network: it may have gone through. Keep the claim; never guess.
    logPayoutIssue("nomba-ambiguous", { ...logBase, reference });
    return res.status(502).json({ error: "Nomba did not confirm this payout", reference });
  }
});
