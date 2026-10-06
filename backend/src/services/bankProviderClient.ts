import axios from "axios";

/**
 * The ONE place the backend talks to the bank payout provider
 * (BANK_PROVIDER_BASE_URL + BANK_PROVIDER_API_KEY). Nothing else in the
 * backend reads those two vars or calls the provider.
 *
 * ASSUMED PROVIDER CONTRACT — the repo had no payout client, so this is the
 * contract these functions assume; align it with your provider's docs
 * here (and only here):
 *   POST {BASE}/name-enquiry   { bankCode, accountNumber }
 *       -> accountName | account_name (top level or under `data`)
 *   POST {BASE}/payouts        { reference, amount, currency:"NGN", bankCode, accountNumber, accountName }
 *       -> status (top level or under `data`)
 *   GET  {BASE}/payouts/{reference}
 *       -> status (top level or under `data`)
 *   Auth: Authorization: Bearer {API_KEY} on every call.
 * Status words are normalised by normalizeStatus(); a word it doesn't
 * recognise is "unknown" and is NEVER treated as success.
 */

export type PayoutStatus = "success" | "pending" | "failed" | "unknown";

export function getProviderConfig(): { baseUrl: string; apiKey: string } | null {
  const baseUrl = process.env.BANK_PROVIDER_BASE_URL?.trim();
  const apiKey = process.env.BANK_PROVIDER_API_KEY?.trim();
  return baseUrl && apiKey ? { baseUrl: baseUrl.replace(/\/+$/, ""), apiKey } : null;
}

export class ProviderNotConfiguredError extends Error {}

/** A definitive "no" from the provider (HTTP 4xx) — safe to treat as "nothing was paid". */
export class ProviderRejectedError extends Error {}

/** Timeout / 5xx / network — the provider MAY have processed it, so the caller must not assume either way. */
export class ProviderAmbiguousError extends Error {}

const SUCCESS = new Set(["success", "successful", "succeeded", "completed", "paid"]);
const PENDING = new Set(["pending", "processing", "queued", "new", "initiated", "in_progress", "in-progress"]);
const FAILED = new Set(["failed", "failure", "rejected", "reversed", "refunded", "cancelled", "canceled", "declined"]);

export function normalizeStatus(raw: unknown): PayoutStatus {
  if (typeof raw !== "string") return "unknown";
  const s = raw.trim().toLowerCase();
  if (SUCCESS.has(s)) return "success";
  if (PENDING.has(s)) return "pending";
  if (FAILED.has(s)) return "failed";
  return "unknown";
}

function client() {
  const cfg = getProviderConfig();
  if (!cfg) throw new ProviderNotConfiguredError("Bank provider is not configured");
  return { cfg, headers: { Authorization: `Bearer ${cfg.apiKey}` } };
}

function classify(err: any): never {
  const status = err?.response?.status;
  if (typeof status === "number" && status >= 400 && status < 500) {
    throw new ProviderRejectedError("The provider rejected the request");
  }
  throw new ProviderAmbiguousError("The provider did not give a definite answer");
}

/** Name enquiry. Returns the account name, or null when the provider couldn't give one. */
export async function nameEnquiry(bankCode: string, accountNumber: string): Promise<string | null> {
  const { cfg, headers } = client();
  try {
    const { data: d } = await axios.post(`${cfg.baseUrl}/name-enquiry`, { bankCode, accountNumber }, { headers, timeout: 15_000 });
    const name = d?.accountName ?? d?.account_name ?? d?.data?.accountName ?? d?.data?.account_name;
    return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
  } catch {
    return null;
  }
}

export interface CreatePayoutInput {
  reference: string;
  ngnAmount: number;
  bankCode: string;
  accountNumber: string;
  accountName: string;
}

export async function createPayout(input: CreatePayoutInput): Promise<PayoutStatus> {
  const { cfg, headers } = client();
  try {
    const { data: d } = await axios.post(
      `${cfg.baseUrl}/payouts`,
      {
        reference: input.reference,
        amount: input.ngnAmount,
        currency: "NGN",
        bankCode: input.bankCode,
        accountNumber: input.accountNumber,
        accountName: input.accountName,
      },
      { headers, timeout: 20_000 }
    );
    return normalizeStatus(d?.status ?? d?.data?.status);
  } catch (err) {
    return classify(err);
  }
}

export async function getPayoutStatus(reference: string): Promise<PayoutStatus> {
  const { cfg, headers } = client();
  try {
    const { data: d } = await axios.get(`${cfg.baseUrl}/payouts/${encodeURIComponent(reference)}`, { headers, timeout: 15_000 });
    return normalizeStatus(d?.status ?? d?.data?.status);
  } catch (err) {
    return classify(err);
  }
}
