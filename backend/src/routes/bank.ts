import { Router } from "express";
import axios from "axios";

export const bankRouter = Router();

/**
 * Bank v1 — name enquiry + public config only. There is deliberately NO
 * cash-out / payout route here: nothing in this file can move money.
 *
 * Env (backend/.env only — never sent to the browser):
 *   BANK_PROVIDER_BASE_URL, BANK_PROVIDER_API_KEY — both required for "live".
 *   BANK_FEE_BPS — off-chain bank cash-out fee in basis points, default 25.
 *     Separate from the Send fee (sendFeeBps); nothing on-chain reads it.
 */

const DEFAULT_BANK_FEE_BPS = 25;

function readFeeBps(): number {
  const raw = process.env.BANK_FEE_BPS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_BANK_FEE_BPS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 10_000 ? n : DEFAULT_BANK_FEE_BPS;
}

function providerConfig(): { baseUrl: string; apiKey: string } | null {
  const baseUrl = process.env.BANK_PROVIDER_BASE_URL?.trim();
  const apiKey = process.env.BANK_PROVIDER_API_KEY?.trim();
  return baseUrl && apiKey ? { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey } : null;
}

/** GET /bank/config — { feeBps, live }. `live` is true only when both provider env vars are set. Never returns the URL or key. */
bankRouter.get("/config", (_req, res) => {
  res.json({ feeBps: readFeeBps(), live: providerConfig() !== null });
});

/**
 * POST /bank/enquire { bankCode, accountNumber } -> { enquiryOk, accountName? , error? }
 *
 * enquiryOk is true ONLY when the provider answered successfully with a
 * non-empty account name; every other outcome (provider not configured,
 * bad input, provider error, no name returned) is enquiryOk:false and the
 * client saves nothing. No retries.
 *
 * ASSUMED PROVIDER CONTRACT (the one place to align with your provider's
 * docs): POST {BASE}/name-enquiry, Bearer auth, body { bankCode,
 * accountNumber }, name read from accountName / account_name /
 * data.accountName / data.account_name.
 */
bankRouter.post("/enquire", async (req, res) => {
  const provider = providerConfig();
  if (!provider) {
    return res.status(503).json({ enquiryOk: false, error: "Bank cash-out is not live yet." });
  }

  const bankCode = typeof req.body?.bankCode === "string" ? req.body.bankCode.trim() : "";
  const accountNumber = typeof req.body?.accountNumber === "string" ? req.body.accountNumber.trim() : "";
  if (!/^[0-9A-Za-z]{2,10}$/.test(bankCode)) {
    return res.status(400).json({ enquiryOk: false, error: "A valid bank code is required." });
  }
  if (!/^\d{10}$/.test(accountNumber)) {
    return res.status(400).json({ enquiryOk: false, error: "Account number must be 10 digits." });
  }

  try {
    const upstream = await axios.post(
      `${provider.baseUrl}/name-enquiry`,
      { bankCode, accountNumber },
      { headers: { Authorization: `Bearer ${provider.apiKey}` }, timeout: 15_000 }
    );
    const d = upstream.data;
    const name = d?.accountName ?? d?.account_name ?? d?.data?.accountName ?? d?.data?.account_name;
    if (typeof name === "string" && name.trim() !== "") {
      return res.json({ enquiryOk: true, accountName: name.trim() });
    }
    return res.json({ enquiryOk: false, error: "Account name could not be verified." });
  } catch {
    // Upstream detail is intentionally not echoed (could carry provider internals).
    return res.json({ enquiryOk: false, error: "Account name could not be verified." });
  }
});
