import axios from "axios";

/**
 * The ONE place the backend talks to the bank payout provider: Nomba (sandbox by default).
 *
 * Env (backend/.env only — never sent to the browser):
 *   NOMBA_CLIENT_ID, NOMBA_CLIENT_SECRET, NOMBA_ACCOUNT_ID — all three required for "live".
 *   NOMBA_BASE_URL — defaults to the sandbox, https://sandbox.nomba.com; set it to go live later.
 *   NOMBA_SENDER_NAME — optional, defaults to "vLitePay".
 *
 * Calls:
 *   POST {BASE}/v1/auth/token/issue  (header accountId; body grant_type=client_credentials, client_id, client_secret)
 *        -> data.access_token, data.expiresAt   (cached until shortly before it expires)
 *   POST {BASE}/v2/transfers/bank    (headers Authorization: Bearer <token>, accountId)
 *        body { amount, accountNumber, accountName, bankCode, merchantTxRef, senderName }
 *        -> { code, description, data: { status, ... } }   "00" = accepted
 * Check these against Nomba's docs when you move past the sandbox. An unrecognised status word is "unknown" and is
 * never treated as success.
 */

export type PayoutStatus = "success" | "pending" | "failed" | "unknown";

export interface NombaConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  accountId: string;
}

export function getProviderConfig(): NombaConfig | null {
  const clientId = process.env.NOMBA_CLIENT_ID?.trim();
  const clientSecret = process.env.NOMBA_CLIENT_SECRET?.trim();
  const accountId = process.env.NOMBA_ACCOUNT_ID?.trim();
  if (!clientId || !clientSecret || !accountId) return null;
  const baseUrl = (process.env.NOMBA_BASE_URL?.trim() || "https://sandbox.nomba.com").replace(/\/+$/, "");
  return { baseUrl, clientId, clientSecret, accountId };
}

export function getSenderName(): string {
  return process.env.NOMBA_SENDER_NAME?.trim() || "vLitePay";
}

export class ProviderNotConfiguredError extends Error {}

/** A definitive "no" from Nomba (HTTP 4xx, or a non-"00" code) — nothing was paid. Carries Nomba's own body. */
export class ProviderRejectedError extends Error {
  constructor(message: string, public readonly response?: unknown) {
    super(message);
  }
}

/** Timeout / 5xx / network — Nomba MAY have processed it, so the caller must not assume either way. */
export class ProviderAmbiguousError extends Error {}

const SUCCESS = new Set(["success", "successful", "succeeded", "completed", "paid"]);
const PENDING = new Set(["pending", "processing", "queued", "new", "initiated", "in_progress", "in-progress", "pending_billing"]);
const FAILED = new Set(["failed", "failure", "rejected", "reversed", "refund", "refunded", "cancelled", "canceled", "declined"]);

export function normalizeStatus(raw: unknown): PayoutStatus {
  if (typeof raw !== "string") return "unknown";
  const s = raw.trim().toLowerCase();
  if (SUCCESS.has(s)) return "success";
  if (PENDING.has(s)) return "pending";
  if (FAILED.has(s)) return "failed";
  return "unknown";
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(cfg: NombaConfig): Promise<string> {
  if (cachedToken && cachedToken.expiresAt - 60_000 > Date.now()) return cachedToken.token;
  try {
    const { data } = await axios.post(
      `${cfg.baseUrl}/v1/auth/token/issue`,
      { grant_type: "client_credentials", client_id: cfg.clientId, client_secret: cfg.clientSecret },
      { headers: { accountId: cfg.accountId, "Content-Type": "application/json" }, timeout: 15_000 }
    );
    const token = data?.data?.access_token;
    if (typeof token !== "string" || !token) throw new ProviderRejectedError("Nomba did not return an access token", data);
    const expiresAt = data?.data?.expiresAt ? Date.parse(data.data.expiresAt) : NaN;
    cachedToken = { token, expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 25 * 60_000 };
    return token;
  } catch (err: any) {
    if (err instanceof ProviderRejectedError) throw err;
    // Nothing has been sent to the transfer endpoint yet, so any token failure is "not paid".
    throw new ProviderRejectedError("Could not authenticate with Nomba", err?.response?.data);
  }
}

export interface BankTransferInput {
  /** NGN */
  amount: number;
  accountNumber: string;
  accountName: string;
  bankCode: string;
  /** Unique per payout; also what ties Nomba's record back to the vLitePay tx. */
  merchantTxRef: string;
  senderName: string;
}

export interface BankTransferResult {
  status: PayoutStatus;
  /** Nomba's full response body, exactly as returned — stored/logged by the caller. */
  response: unknown;
}

export async function createBankTransfer(input: BankTransferInput): Promise<BankTransferResult> {
  const cfg = getProviderConfig();
  if (!cfg) throw new ProviderNotConfiguredError("Bank provider is not configured");
  const token = await getAccessToken(cfg);

  try {
    const { data } = await axios.post(`${cfg.baseUrl}/v2/transfers/bank`, input, {
      headers: { Authorization: `Bearer ${token}`, accountId: cfg.accountId, "Content-Type": "application/json" },
      timeout: 25_000,
    });
    // HTTP 200 but not Nomba's success code -> Nomba said no.
    if (data?.code !== undefined && String(data.code) !== "00") {
      throw new ProviderRejectedError(data?.description || "Nomba declined the transfer", data);
    }
    return { status: normalizeStatus(data?.data?.status), response: data };
  } catch (err: any) {
    if (err instanceof ProviderRejectedError) throw err;
    const status = err?.response?.status;
    if (typeof status === "number" && status >= 400 && status < 500) {
      throw new ProviderRejectedError(err?.response?.data?.description || "Nomba rejected the transfer", err?.response?.data);
    }
    throw new ProviderAmbiguousError("Nomba did not give a definite answer");
  }
}
