import { erc20Abi, formatUnits } from "viem";
import { TOKENS, type TokenSymbol } from "@/lib/constants";

/**
 * Swap success detection that doesn't depend on the kit handing back a txHash. A swap the kit already accepted is a success
 * when ANY of these is true: the result carries a tx hash (txHash / transactionHash / hash); it carries a batchId whose batch
 * confirmed; or the destination token balance rose by about the quoted amount. "Batch already submitted" (code 3002) means
 * the swap WAS accepted — it is never re-submitted, only waited on. A red error is only for a failed status, or a timeout with
 * no credit. Pure helpers + one orchestrator; shared by the server route (Circle wallets) and the client hook (WalletConnect).
 */

export type SettleVia = "tx" | "batch" | "balance" | "kit";

const TX_HASH = /^0x[0-9a-fA-F]{64}$/;

function chainOf(err: unknown): unknown[] {
  const out: unknown[] = [];
  let cur: unknown = err;
  for (let i = 0; i < 6 && cur; i++) {
    out.push(cur);
    cur = (cur as { cause?: unknown } | null)?.cause;
  }
  return out;
}

/** txHash / transactionHash / hash on the result (or, failing that, the last receipt of a batch status). "" if none. */
export function pickTxHash(x: unknown): string {
  const r = x as Record<string, unknown> | null | undefined;
  if (!r || typeof r !== "object") return "";
  for (const key of ["txHash", "transactionHash", "hash"]) {
    const v = r[key];
    if (typeof v === "string" && TX_HASH.test(v)) return v;
  }
  const receipts = r.receipts;
  if (Array.isArray(receipts)) {
    for (let i = receipts.length - 1; i >= 0; i--) {
      const rc = receipts[i] as Record<string, unknown> | null;
      const v = rc?.transactionHash ?? rc?.txHash;
      if (typeof v === "string" && TX_HASH.test(v)) return v;
    }
  }
  return "";
}

/** The wallet-assigned batch identifier, from the result or from an error (property, `.data`, or its message). */
export function pickBatchId(x: unknown): string | null {
  for (const e of chainOf(x)) {
    const r = e as Record<string, unknown> | null;
    if (!r || typeof r !== "object") continue;
    const direct = r.batchId ?? (r.data as Record<string, unknown> | undefined)?.batchId;
    if (typeof direct === "string" && direct) return direct;
    const msg = typeof r.message === "string" ? r.message : "";
    const m = msg.match(/batch[\s_-]?id\W{0,3}([0-9a-zA-Z-]{6,})/i);
    if (m) return m[1];
  }
  return null;
}

/** Code 3002 / "batch already submitted": the kit already has this batch — do NOT submit again. */
export function isBatchAlreadySubmitted(err: unknown): boolean {
  return chainOf(err).some((e) => {
    const r = e as Record<string, unknown> | null;
    if (!r || typeof r !== "object") return false;
    if (r.code === 3002 || r.code === "3002") return true;
    return /\b3002\b|batch (was )?already (been )?submitted/i.test(typeof r.message === "string" ? r.message : "");
  });
}

/**
 * An EXPLICIT failure on a kit result: progress.status / status / state naming a failure. A result with no hash is NOT a failure —
 * when the kit returns without throwing after the user confirmed, the swap is treated as done (hash, explorer link or neither).
 */
export function isExplicitSwapFailure(result: unknown): boolean {
  const r = result as Record<string, unknown> | null | undefined;
  if (!r || typeof r !== "object") return false;
  const progress = r.progress as Record<string, unknown> | undefined;
  return [progress?.status, r.status, r.state].some(
    (v) => typeof v === "string" && ["FAILED", "FAILURE", "ERROR", "CANCELLED", "CANCELED", "REVERTED", "REJECTED"].includes(v.toUpperCase())
  );
}

/** Thrown by the client when the Circle execute stream ends with neither a result nor an error (e.g. the connection was cut). */
export class SwapStreamEndedError extends Error {
  /** True when a signing challenge had already been handed to the user — the swap may well have gone through. */
  afterChallenge: boolean;
  constructor(afterChallenge: boolean) {
    super("Network request failed — the connection was interrupted before the swap result arrived");
    this.name = "SwapStreamEndedError";
    this.afterChallenge = afterChallenge;
  }
}

export type BatchState = { state: "confirmed" | "failed" | "pending"; txHash: string };

/** EIP-5792 wallet_getCallsStatus in any of its shapes: 100 pending / 2xx confirmed / 4xx-6xx failed, or a status string. */
export function normalizeBatchStatus(raw: unknown): BatchState {
  const r = (typeof raw === "string" ? { status: raw } : raw) as Record<string, unknown> | null;
  const txHash = pickTxHash(r);
  if (!r || typeof r !== "object") return { state: "pending", txHash };
  const code = typeof r.statusCode === "number" ? r.statusCode : typeof r.status === "number" ? r.status : undefined;
  const s = typeof r.status === "string" ? r.status.toLowerCase() : "";
  if ((code !== undefined && code >= 400) || ["failed", "failure", "reverted", "rejected", "error"].includes(s)) {
    return { state: "failed", txHash };
  }
  if ((code !== undefined && code >= 200 && code < 300) || ["confirmed", "success", "completed", "complete", "done"].includes(s)) {
    return { state: "confirmed", txHash };
  }
  return { state: "pending", txHash };
}

/** Minimum credit that counts as "the swap landed": the quote's stop limit (already slippage-bounded), else ~95% of the quote. */
export function creditThreshold(expectedOut?: string | number, stopLimit?: string | number): number {
  const stop = Number(stopLimit);
  if (Number.isFinite(stop) && stop > 0) return stop;
  const exp = Number(expectedOut);
  if (Number.isFinite(exp) && exp > 0) return exp * 0.95;
  return 0;
}

/** A balance increase counts when it is positive and reaches the threshold (2% rounding tolerance); with no quote, any rise. */
export function creditedEnough(delta: number, threshold: number): boolean {
  return delta > 0 && (threshold <= 0 || delta >= threshold * 0.98);
}

function trimAmount(n: number): string {
  return n.toFixed(8).replace(/\.?0+$/, "") || "0";
}

/** Token balance in token units (any viem public client). */
export async function readTokenUnits(
  client: { readContract: (args: any) => Promise<unknown> },
  owner: string,
  symbol: TokenSymbol
): Promise<number> {
  const t = TOKENS[symbol];
  const raw = (await client.readContract({
    address: t.address as `0x${string}`,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner as `0x${string}`],
  })) as bigint;
  return Number(formatUnits(raw, t.decimals));
}

async function pollUntil<T>(probe: () => Promise<T | null>, timeoutMs: number, intervalMs: number): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      const v = await probe();
      if (v !== null) return v;
    } catch {
      // a failed probe just means "not yet" — keep polling until the deadline
    }
    if (Date.now() + intervalMs >= deadline) return null;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
}

export type Settlement =
  | { ok: true; via: SettleVia; txHash: string; amountOut?: string }
  | { ok: false; reason: "failed" | "timeout" };

/**
 * Called after the kit call. Returns:
 *  - null when this isn't an "accepted but unconfirmed" case — the result already has a tx hash (caller uses it as-is), or the
 *    error is a genuine one (caller handles it exactly as before);
 *  - { ok: true, … } once a tx hash / confirmed batch / balance credit proves the swap landed;
 *  - { ok: false } only for a failed batch, or a timeout with no credit.
 */
export async function settleAcceptedSwap(input: {
  result: unknown;
  error: unknown;
  /** Destination-token balance before the swap, in token units. null → can't verify by balance. */
  before: number | null;
  readAfter: () => Promise<number>;
  /** wallet_getCallsStatus for the WalletConnect/injected path. Absent on the server (no provider). */
  getBatchStatus?: (batchId: string) => Promise<unknown>;
  expectedOut?: string | number;
  stopLimit?: string | number;
  batchTimeoutMs?: number;
  creditTimeoutMs?: number;
  /** The stream was cut after the user confirmed: treat the swap as accepted and verify it by batch/balance. */
  assumeAccepted?: boolean;
}): Promise<Settlement | null> {
  const { result, error } = input;
  if (result && pickTxHash(result)) return null;
  const accepted = !!input.assumeAccepted || !!result || (!!error && isBatchAlreadySubmitted(error));
  if (!accepted) return null;

  const batchId = pickBatchId(result) ?? pickBatchId(error);
  const r = result as Record<string, unknown> | null;

  // A confirmed batch status already on the result (batchId + status confirmed/success).
  if (batchId && r) {
    const inline = normalizeBatchStatus({ status: r.status ?? (r.progress as Record<string, unknown> | undefined)?.status, statusCode: r.statusCode });
    if (inline.state === "confirmed") return { ok: true, via: "batch", txHash: pickTxHash(r) || inline.txHash };
    if (inline.state === "failed") return { ok: false, reason: "failed" };
  }

  // Poll the batch (never re-submit) until it confirms, fails, or the short timeout passes.
  if (batchId && input.getBatchStatus) {
    const getBatchStatus = input.getBatchStatus;
    const final = await pollUntil(
      async () => {
        const s = normalizeBatchStatus(await getBatchStatus(batchId));
        return s.state === "pending" ? null : s;
      },
      input.batchTimeoutMs ?? 30_000,
      2_000
    );
    if (final?.state === "confirmed") return { ok: true, via: "batch", txHash: final.txHash };
    if (final?.state === "failed") return { ok: false, reason: "failed" };
  }

  // Last check: did the destination token actually arrive?
  if (input.before !== null) {
    const before = input.before;
    const threshold = creditThreshold(input.expectedOut, input.stopLimit);
    const delta = await pollUntil(
      async () => {
        const d = (await input.readAfter()) - before;
        return creditedEnough(d, threshold) ? d : null;
      },
      input.creditTimeoutMs ?? 30_000,
      3_000
    );
    if (delta !== null) return { ok: true, via: "balance", txHash: "", amountOut: trimAmount(delta) };
  }

  return { ok: false, reason: "timeout" };
}

export const SWAP_FAILED_MESSAGE = "Swap failed. Nothing was swapped — try again.";
export const SWAP_UNCONFIRMED_MESSAGE = "Swap not confirmed — no credit received yet. Check your balance before trying again.";
