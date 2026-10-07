import { NextRequest, NextResponse } from "next/server";
import {
  readTradesFromChain,
  prepareIndexerRun,
  nextIndexerWindow,
  readIndexerWindow,
  commitIndexerCursor,
  IndexerStopError,
} from "@/lib/indexer-chain-reader";
import { upsertTrade, upsertDeposit } from "@/lib/supabase-indexer";

/**
 * POST /api/admin/index-sync
 *
 * Manually-triggered, idempotent sync. It writes rows for exactly two
 * things — nothing else is indexed (no offers, disputes, merchant
 * applications, and never Send, Swap, Top Up or CCTP payments):
 *   1. a P2P trade, once its offer has been taken (p2p_trades);
 *   2. an incoming USDC / EURC / cirBTC transfer to a user Arc address
 *      (wallet_deposits).
 * It creates no notifications — no bell, no email.
 *
 * How it scans (see lib/indexer-chain-reader.ts):
 *   - ONE cursor (indexer_cursor, id "indexer:main"). Each step reads a
 *     fixed 10-block window, writes that window's rows, and only then moves
 *     the cursor to the window's last block.
 *   - On a rate limit (or any scan/write failure) the run logs it and STOPS.
 *     The cursor stays where it is — it never skips ahead — so the next run
 *     retries the same window first.
 *   - The trades phase below re-reads the recent trade window (the existing
 *     TRADE_SCAN_LIMIT, unchanged) so a trade's row stays current as it
 *     moves through its lifecycle.
 *
 * Trigger it manually:
 *   curl -X POST http://localhost:3000/api/admin/index-sync \
 *     -H "x-indexer-secret: $INDEXER_SYNC_SECRET"
 *
 * Optional lightweight protection: if INDEXER_SYNC_SECRET is set, the
 * caller must send it via the x-indexer-secret header.
 */
export async function POST(req: NextRequest) {
  const requiredSecret = process.env.INDEXER_SYNC_SECRET;
  if (requiredSecret && req.headers.get("x-indexer-secret") !== requiredSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results: {
    trades: { synced: number; failed: number; error?: string };
    events: {
      windows: number;
      tradesSynced: number;
      depositsSynced: number;
      failed: number;
      /** Last block fully processed (the cursor). */
      cursor?: string;
      /** Set when the run ended early; the cursor was left at `cursor`. */
      stopped?: { reason: "rate_limited" | "scan_failed" | "write_failed"; fromBlock: string; toBlock: string };
      error?: string;
    };
  } = {
    trades: { synced: 0, failed: 0 },
    events: { windows: 0, tradesSynced: 0, depositsSynced: 0, failed: 0 },
  };

  // Each phase is independently try/caught so one failing never blocks the other.

  try {
    const trades = await readTradesFromChain();
    for (const trade of trades) {
      const ok = await upsertTrade(trade);
      ok ? results.trades.synced++ : results.trades.failed++;
    }
  } catch (err) {
    results.trades.error = err instanceof Error ? err.message : "Trades sync failed";
    console.error("[index-sync] trades phase failed:", err);
  }

  try {
    const run = await prepareIndexerRun();

    for (let step = nextIndexerWindow(run); step; step = nextIndexerWindow(run)) {
      const { fromBlock, toBlock } = step;

      const rows = await readIndexerWindow(run, fromBlock, toBlock).catch((err: unknown) => {
        if (err instanceof IndexerStopError) return err;
        throw err;
      });
      if (rows instanceof IndexerStopError) {
        // Already logged where it happened. Stop; cursor untouched.
        results.events.stopped = {
          reason: rows.rateLimited ? "rate_limited" : "scan_failed",
          fromBlock: fromBlock.toString(),
          toBlock: toBlock.toString(),
        };
        break;
      }

      let writeFailed = false;
      for (const trade of rows.trades) {
        if (await upsertTrade(trade)) results.events.tradesSynced++;
        else {
          results.events.failed++;
          writeFailed = true;
        }
      }
      for (const deposit of rows.deposits) {
        if (await upsertDeposit(deposit)) results.events.depositsSynced++;
        else {
          results.events.failed++;
          writeFailed = true;
        }
      }

      if (writeFailed) {
        // A row didn't land — don't advance past this window; the next run re-reads it (upserts are idempotent).
        console.warn(`[index-sync] a row write failed in ${fromBlock}-${toBlock}; cursor stays at ${run.cursor}, stopping this run`);
        results.events.stopped = { reason: "write_failed", fromBlock: fromBlock.toString(), toBlock: toBlock.toString() };
        break;
      }

      await commitIndexerCursor(toBlock);
      run.cursor = toBlock;
      results.events.windows++;
    }

    results.events.cursor = run.cursor.toString();
  } catch (err) {
    results.events.error = err instanceof Error ? err.message : "Event sync failed";
    console.error("[index-sync] event phase failed:", err);
  }

  const anyPhaseErrored = Object.values(results).some((r) => r.error);

  return NextResponse.json({ ok: !anyPhaseErrored, complete: !results.events.stopped, results });
}
