import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { TOKENS, type TokenSymbol } from "@/lib/constants";
import { formatUnits } from "viem";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/stats — read-only counts from what the indexer already persists. No chain reads, no scans, no writes.
 *   trades   : p2p_trades rows by status (TradeStatus: 0 Locked, 1 FiatMarked, 2 Released, 3 Disputed, 4 Resolved, 5 Cancelled)
 *   deposits : wallet_deposits rows, all-time and indexed in the last 7 days (synced_at)
 *   volume   : sums of the SAME saved rows per token — completed (Released) P2P trades and indexed deposits. This is the only
 *              volume the app persists; Send / Swap / Top Up / CCTP / Earn are not stored server-side, so they are not in it.
 * A section whose table can't be read comes back null — the page shows "Unavailable", never a made-up number.
 *
 * Auth is the project's existing server-side admin secret (INDEXER_SYNC_SECRET in the x-indexer-secret header), same as
 * /api/admin/index-sync and /api/admin/promo. The service-role client never leaves the server.
 */
function authorize(req: NextRequest): NextResponse | null {
  const secret = process.env.INDEXER_SYNC_SECRET;
  if (!secret) return NextResponse.json({ error: "Admin secret is not configured (INDEXER_SYNC_SECRET)" }, { status: 503 });
  if (req.headers.get("x-indexer-secret") !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return null;
}

async function countRows(admin: SupabaseClient, table: string, apply?: (q: any) => any): Promise<number | null> {
  let q: any = admin.from(table).select("*", { count: "exact", head: true });
  if (apply) q = apply(q);
  const { count, error } = await q;
  if (error) {
    console.warn(`[admin-stats] count on ${table} failed:`, error.message);
    return null;
  }
  return count ?? 0;
}

/** Sum a saved `amount` column per token symbol (smallest units, exact BigInt math), then format with the token's decimals. */
async function sumByToken(admin: SupabaseClient, table: string, apply?: (q: any) => any): Promise<Record<string, string> | null> {
  const PAGE = 1000;
  const MAX_ROWS = 50_000; // safety stop; a testnet table is far below this
  const totals: Record<string, bigint> = {};
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    let q: any = admin.from(table).select("token_symbol, amount").range(from, from + PAGE - 1);
    if (apply) q = apply(q);
    const { data, error } = await q;
    if (error) {
      console.warn(`[admin-stats] volume read on ${table} failed:`, error.message);
      return null;
    }
    for (const row of (data ?? []) as { token_symbol: string; amount: string | number }[]) {
      try {
        const raw = typeof row.amount === "number" ? String(Math.trunc(row.amount)) : String(row.amount).split(".")[0];
        totals[row.token_symbol] = (totals[row.token_symbol] ?? 0n) + BigInt(raw);
      } catch {
        // an unparsable amount is skipped rather than guessed
      }
    }
    if (!data || data.length < PAGE) break;
  }
  const out: Record<string, string> = {};
  for (const symbol of Object.keys(TOKENS) as TokenSymbol[]) {
    out[symbol] = formatUnits(totals[symbol] ?? 0n, TOKENS[symbol].decimals);
  }
  return out;
}

export async function GET(req: NextRequest) {
  const denied = authorize(req);
  if (denied) return denied;

  const supabase = getSupabaseAdmin();
  if (!supabase) return NextResponse.json({ error: "Supabase is not configured" }, { status: 503 });
  const admin = supabase as unknown as SupabaseClient;

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [locked, fiatMarked, released, disputed, resolved, cancelled, depositsTotal, deposits7d] = await Promise.all([
    countRows(admin, "p2p_trades", (q) => q.eq("status", 0)),
    countRows(admin, "p2p_trades", (q) => q.eq("status", 1)),
    countRows(admin, "p2p_trades", (q) => q.eq("status", 2)),
    countRows(admin, "p2p_trades", (q) => q.eq("status", 3)),
    countRows(admin, "p2p_trades", (q) => q.eq("status", 4)),
    countRows(admin, "p2p_trades", (q) => q.eq("status", 5)),
    countRows(admin, "wallet_deposits"),
    countRows(admin, "wallet_deposits", (q) => q.gte("synced_at", sevenDaysAgo)),
  ]);

  const [p2pVolume, depositVolume] = await Promise.all([
    sumByToken(admin, "p2p_trades", (q) => q.eq("status", 2)),
    sumByToken(admin, "wallet_deposits"),
  ]);

  const tradeParts = [locked, fiatMarked, released, disputed, resolved, cancelled];
  const trades = tradeParts.some((n) => n === null)
    ? null
    : {
        active: (locked as number) + (fiatMarked as number),
        completed: released as number,
        disputed: disputed as number,
        resolved: resolved as number,
        cancelled: cancelled as number,
      };
  const deposits = depositsTotal === null || deposits7d === null ? null : { total: depositsTotal, last7d: deposits7d };

  return NextResponse.json({ trades, deposits, volume: { p2pCompleted: p2pVolume, deposits: depositVolume }, generatedAt: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
