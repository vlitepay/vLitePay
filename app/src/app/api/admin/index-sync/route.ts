import { NextRequest, NextResponse } from "next/server";
import {
  readTradesFromChain,
  prepareIndexerRun,
  nextStreamWindow,
  readStreamWindow,
  commitStreamCursor,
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
 *   - Four independent streams, each with its OWN cursor (indexer_cursor ids "indexer:p2p:escrow", "indexer:deposit:USDC",
 *     "indexer:deposit:EURC", "indexer:deposit:cirBTC"): the P2P trade events (TradeLocked, FiatMarkedSent, TradeReleased,
 *     TradeReleasedCrossChain) and the three tokens' incoming transfers. Each step reads one small fixed window (default 10
 *     blocks, INDEXER_LOG_SCAN_BLOCKS, never above 50; concrete fromBlock/toBlock, never a bare "latest"), writes that window's
 *     rows, and only then moves THAT stream's cursor to the window's last block.
 *   - On a rate limit (or any scan/write failure) that stream logs it and STOPS; its cursor stays where it is — it never skips
 *     ahead — so the next run retries the same window first. The other streams still run.
 *   - The trades phase below re-reads the recent trade window (the existing TRADE_SCAN_LIMIT, unchanged) so a trade's row stays
 *     current as it moves through its lifecycle.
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

  type StreamResult = {
    windows: number;
    tradesSynced: number;
    depositsSynced: number;
    failed: number;
    /** Last block fully processed for this stream (its cursor). */
    cursor: string;
    /** Set when this stream ended early; its cursor was left at `cursor`. */
    stopped?: { reason: "rate_limited" | "scan_failed" | "write_failed" | "cursor_not_saved"; fromBlock: string; toBlock: string };
  };

  const results: {
    trades: { synced: number; failed: number; error?: string };
    events: {
      windows: number;
      tradesSynced: number;
      depositsSynced: number;
      failed: number;
      /** First stream that stopped early, if any (details per stream below). */
      stopped?: StreamResult["stopped"] & { stream: string };
      streams: Record<string, StreamResult>;
      error?: string;
    };
  } = {
    trades: { synced: 0, failed: 0 },
    events: { windows: 0, tradesSynced: 0, depositsSynced: 0, failed: 0, streams: {} },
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

    // Streams run one after another; a failure inside one never aborts the next.
    for (const stream of run.streams) {
      const sr: StreamResult = { windows: 0, tradesSynced: 0, depositsSynced: 0, failed: 0, cursor: stream.cursor.toString() };
      results.events.streams[stream.id] = sr;
      const stopStream = (reason: NonNullable<StreamResult["stopped"]>["reason"], fromBlock: bigint, toBlock: bigint) => {
        sr.stopped = { reason, fromBlock: fromBlock.toString(), toBlock: toBlock.toString() };
        if (!results.events.stopped) results.events.stopped = { ...sr.stopped, stream: stream.id };
      };

      try {
        for (let step = nextStreamWindow(run, stream); step; step = nextStreamWindow(run, stream)) {
          const { fromBlock, toBlock } = step;

          const rows = await readStreamWindow(run, stream, fromBlock, toBlock).catch((err: unknown) => {
            if (err instanceof IndexerStopError) return err;
            throw err;
          });
          if (rows instanceof IndexerStopError) {
            // Already logged where it happened. Stop this stream; its cursor is untouched.
            stopStream(rows.rateLimited ? "rate_limited" : "scan_failed", fromBlock, toBlock);
            break;
          }

          let writeFailed = false;
          for (const trade of rows.trades) {
            if (await upsertTrade(trade)) sr.tradesSynced++;
            else {
              sr.failed++;
              writeFailed = true;
            }
          }
          for (const deposit of rows.deposits) {
            if (await upsertDeposit(deposit)) sr.depositsSynced++;
            else {
              sr.failed++;
              writeFailed = true;
            }
          }

          if (writeFailed) {
            // A row didn't land — don't advance past this window; the next run re-reads it (upserts are idempotent).
            console.warn(`[index-sync] a row write failed in ${stream.id} ${fromBlock}-${toBlock}; its cursor stays at ${stream.cursor}, stopping this stream`);
            stopStream("write_failed", fromBlock, toBlock);
            break;
          }

          if (!(await commitStreamCursor(stream, toBlock))) {
            // Rows are in (idempotent) but the cursor couldn't be saved: stop rather than keep scanning with an unsaved position.
            stopStream("cursor_not_saved", fromBlock, toBlock);
            break;
          }
          sr.windows++;
          sr.cursor = stream.cursor.toString();
        }
      } catch (err) {
        // Anything unexpected in one stream is that stream's problem only.
        console.error(`[index-sync] stream ${stream.id} failed:`, err);
        sr.failed++;
        stopStream("scan_failed", stream.cursor + 1n, stream.cursor + 1n);
      }

      results.events.windows += sr.windows;
      results.events.tradesSynced += sr.tradesSynced;
      results.events.depositsSynced += sr.depositsSynced;
      results.events.failed += sr.failed;
    }
  } catch (err) {
    results.events.error = err instanceof Error ? err.message : "Event sync failed";
    console.error("[index-sync] event phase failed:", err);
  }

  const anyPhaseErrored = Object.values(results).some((r) => r.error);

  return NextResponse.json({ ok: !anyPhaseErrored, complete: !results.events.stopped, results });
}
