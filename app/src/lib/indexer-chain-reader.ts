import "server-only";
import { createPublicClient, http } from "viem";
import type { SupabaseClient } from "@supabase/supabase-js";
import { arcTestnet, CONTRACTS, TOKENS, TokenSymbol, OFFER_SCAN_LIMIT, TRADE_SCAN_LIMIT } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import type { OfferRowInput, TradeRowInput, DisputeRowInput, DepositRowInput } from "@/lib/supabase-indexer";

/**
 * SERVER-ONLY. Reads current P2PEscrow state directly from the chain, for
 * app/api/admin/index-sync/route.ts to upsert into Supabase.
 *
 * Deliberately mirrors the exact scan patterns already proven in the
 * frontend hooks — same scan limits (OFFER_SCAN_LIMIT/TRADE_SCAN_LIMIT),
 * same "nextId then scan backwards" shape as useOffers.ts/
 * useDisputedTrades.ts — rather than inventing a different discovery
 * strategy server-side. The event-driven part (readIndexerWindow below)
 * walks fixed 10-block windows from ONE persisted cursor and reads only
 * TradeLocked (a P2P trade, once its offer is taken) plus incoming
 * USDC/EURC/cirBTC Transfers to user addresses — NEVER from block 0 (Arc's
 * public testnet RPC prunes history and rejects that outright). On a rate
 * limit (or any scan error) it logs, stops the run and leaves the cursor
 * where it is; it never skips ahead.
 *
 * Same Arc Testnet publicClient construction already used in
 * lib/verify-trade-participant.ts, kept as its own instance here rather
 * than importing (that file doesn't export its client) — avoids touching
 * an already-working file for an unrelated feature.
 */

const ARC_RPC_URL =
  process.env.ARC_RPC_URL || process.env.NEXT_PUBLIC_ARC_RPC_URL || "https://rpc.testnet.arc.network";

const publicClient = createPublicClient({
  chain: arcTestnet,
  transport: http(ARC_RPC_URL),
});

const symbolByAddress: Record<string, TokenSymbol> = Object.fromEntries(
  (Object.keys(TOKENS) as TokenSymbol[]).map((s) => [TOKENS[s].address.toLowerCase(), s])
);

function mapOfferResult(o: any): OfferRowInput {
  return {
    offer_id: o.id.toString(),
    merchant_address: o.merchant as string,
    side: Number(o.side),
    token_address: o.token as string,
    token_symbol: symbolByAddress[(o.token as string).toLowerCase()] ?? "USDC",
    fiat_currency: o.fiatCurrency as string,
    rate: o.rate.toString(),
    min_amount: o.minAmount.toString(),
    max_amount: o.maxAmount.toString(),
    terms: o.terms as string,
    active: o.active as boolean,
    paused: o.paused as boolean,
    views: o.views.toString(),
    trades_count: o.tradesCount.toString(),
    volume: o.volume.toString(),
    created_at_chain: o.createdAt.toString(),
  };
}

function mapTradeResult(t: any): TradeRowInput {
  return {
    trade_id: t.id.toString(),
    offer_id: t.offerId.toString(),
    token_address: t.token as string,
    token_symbol: symbolByAddress[(t.token as string).toLowerCase()] ?? "USDC",
    amount: t.amount.toString(),
    maker_fee_amount: t.makerFeeAmount.toString(),
    taker_fee_amount: t.takerFeeAmount.toString(),
    crypto_buyer: t.cryptoBuyer as string,
    crypto_seller: t.cryptoSeller as string,
    fiat_amount: t.fiatAmount.toString(),
    fiat_currency: t.fiatCurrency as string,
    status: Number(t.status),
    locked_at: t.lockedAt.toString(),
    timer_duration: t.timerDuration.toString(),
    fiat_marked_at: t.fiatMarkedAt.toString(),
    dispute_raised: t.disputeRaised as boolean,
    evidence_uri: t.evidenceURI as string,
  };
}

/** Fetches specific offer ids directly (not windowed by OFFER_SCAN_LIMIT) — kept for callers that need an offer by id regardless of the scan window. */
async function readOffersByIds(ids: number[]): Promise<OfferRowInput[]> {
  if (!CONTRACTS.p2pEscrow || ids.length === 0) return [];
  const results = await publicClient.multicall({
    contracts: ids.map((id) => ({
      address: CONTRACTS.p2pEscrow,
      abi: p2pEscrowAbi,
      functionName: "getOffer" as const,
      args: [BigInt(id)] as const,
    })),
  });
  return results
    .map((r) => (r.status === "success" ? mapOfferResult(r.result as any) : null))
    .filter((o): o is OfferRowInput => o !== null);
}

/** Same idea as readOffersByIds, for trades. */
async function readTradesByIds(ids: number[]): Promise<TradeRowInput[]> {
  if (!CONTRACTS.p2pEscrow || ids.length === 0) return [];
  const results = await publicClient.multicall({
    contracts: ids.map((id) => ({
      address: CONTRACTS.p2pEscrow,
      abi: p2pEscrowAbi,
      functionName: "getTrade" as const,
      args: [BigInt(id)] as const,
    })),
  });
  return results
    .map((r) => (r.status === "success" ? mapTradeResult(r.result as any) : null))
    .filter((t): t is TradeRowInput => t !== null);
}

export async function readOffersFromChain(): Promise<OfferRowInput[]> {
  if (!CONTRACTS.p2pEscrow) return [];

  const nextId = Number(
    await publicClient.readContract({
      address: CONTRACTS.p2pEscrow,
      abi: p2pEscrowAbi,
      functionName: "nextOfferId",
    })
  );

  const scanFrom = Math.max(1, nextId - OFFER_SCAN_LIMIT);
  const ids = Array.from({ length: Math.max(0, nextId - scanFrom) }, (_, i) => scanFrom + i);
  return readOffersByIds(ids);
}

export async function readTradesFromChain(): Promise<TradeRowInput[]> {
  if (!CONTRACTS.p2pEscrow) return [];

  const nextId = Number(
    await publicClient.readContract({
      address: CONTRACTS.p2pEscrow,
      abi: p2pEscrowAbi,
      functionName: "nextTradeId",
    })
  );

  const scanFrom = Math.max(1, nextId - TRADE_SCAN_LIMIT);
  const ids = Array.from({ length: Math.max(0, nextId - scanFrom) }, (_, i) => scanFrom + i);
  return readTradesByIds(ids);
}

/** Disputes aren't a separate on-chain entity — same as
 * hooks/useDisputedTrades.ts, derived by filtering trades for
 * disputeRaised/status. Reuses readTradesFromChain rather than a second
 * scan. Kept for the existing full-window sync phase in route.ts.
 * DisputeRaised/DisputeResolved aren't in this pass's allowed cursor-key
 * set, so raised_by stays this best-effort crypto_buyer placeholder
 * (the event scan no longer looks for the real
 * raiser/arbiter address). */
export async function readDisputesFromChain(): Promise<DisputeRowInput[]> {
  const trades = await readTradesFromChain();
  return trades
    .filter((t) => t.dispute_raised)
    .map((t) => ({
      trade_id: t.trade_id,
      offer_id: t.offer_id,
      raised_by: t.crypto_buyer, // best-effort placeholder — real raiser/arbiter is not scanned
      evidence_uri: t.evidence_uri,
      status: t.status,
    }));
}

/**
 * How far back a key's FIRST scan starts if it has no persisted cursor
 * yet (see prepareIndexerRun/readCursor below) and INDEXER_FROM_BLOCK isn't
 * set — Arc's public testnet RPC prunes history, so starting from block 0
 * fails outright with "pruned history unavailable" rather than just being
 * slow. Only relevant once per cursor key, ever — every run after a key's
 * first successful scan reads from its persisted cursor instead.
 */
const DEFAULT_LOG_SCAN_BLOCKS = 50_000n;

/**
 * Arc's public testnet RPC (rpc.testnet.arc.network) is strict: wide
 * eth_getLogs ranges are rejected and it rate-limits hard. So the log scan
 * walks FIXED 10-block windows (also Alchemy's free-tier eth_getLogs cap),
 * one event per request (never an OR'd multi-event topics[0] filter). There
 * is deliberately no env override — nothing here can widen the window.
 */
const LOG_CHUNK_BLOCKS = 10n;

async function resolveLatestBlock(): Promise<bigint> {
  return publicClient.getBlockNumber();
}

/**
 * The ONE persistent cursor (table: indexer_cursor — see
 * supabase/indexer_cursor.sql), row id INDEXER_CURSOR_KEY. Its last_block
 * is the last block whose 10-block window was fully scanned for every
 * stream AND whose rows were written. It only ever moves forward, one
 * finished window at a time, and is never advanced past a window that
 * failed. INDEXER_FROM_BLOCK is ONLY consulted when no cursor exists yet.
 * Supabase not configured (no service-role key) degrades safely: the
 * cursor can't persist, so every run behaves like a first run.
 */
function untypedAdmin(): SupabaseClient | null {
  const admin = getSupabaseAdmin();
  return admin ? (admin as unknown as SupabaseClient) : null;
}

async function readCursor(key: string): Promise<bigint | null> {
  const admin = untypedAdmin();
  if (!admin) return null;
  try {
    const { data, error } = await admin.from("indexer_cursor").select("last_block").eq("id", key).maybeSingle();
    if (error || !data) return null;
    return BigInt((data as any).last_block);
  } catch (err) {
    console.warn(`[indexer-chain-reader] readCursor(${key}) failed:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function writeCursor(key: string, lastBlock: bigint): Promise<void> {
  const admin = untypedAdmin();
  if (!admin) return;
  try {
    const { error } = await admin
      .from("indexer_cursor")
      .upsert({ id: key, last_block: lastBlock.toString(), updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) console.warn(`[indexer-chain-reader] writeCursor(${key}) failed:`, error.message);
  } catch (err) {
    console.warn(`[indexer-chain-reader] writeCursor(${key}) threw:`, err instanceof Error ? err.message : err);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run-level stop. Thrown by readIndexerWindow on ANY failure — a rate
 * limit above all — and caught by the sync route, which ends the run
 * right there. The cursor is NOT moved, so the next run retries this very
 * window first. There is no retry, no halving and no skip-ahead.
 */
export class IndexerStopError extends Error {
  constructor(
    message: string,
    public readonly rateLimited: boolean,
    public readonly fromBlock: bigint,
    public readonly toBlock: bigint
  ) {
    super(message);
    this.name = "IndexerStopError";
  }
}

/** Arc's public RPC's rate-limit signature. */
const RATE_LIMIT_ERROR_PATTERN = /rate.?limit|-32005|\b429\b/i;

/** Proactive pause between every eth_getLogs call. */
const INTER_CALL_SLEEP_MS = 400;

/** The single cursor row. */
const INDEXER_CURSOR_KEY = "indexer:main";

/** Per-stream cursor rows from before there was one cursor; read ONCE to seed the new cursor so nothing is rescanned from scratch or missed. */
const LEGACY_CURSOR_KEYS = ["p2p:TradeLocked", "deposit:USDC", "deposit:EURC", "deposit:cirBTC"] as const;

const erc20TransferEventAbi = [
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
] as const;

export interface IndexerRun {
  latestBlock: bigint;
  /** Last fully processed block; the next window starts at cursor + 1. */
  cursor: bigint;
  /** Addresses a Transfer must NOT be to (our own contracts + treasury) so Send/Swap/Top Up/CCTP payments aren't indexed as deposits. */
  excluded: Set<string>;
}

/** Resolves the latest block, the single cursor, and the exclusion set — once per run. */
export async function prepareIndexerRun(): Promise<IndexerRun> {
  const latestBlock = await resolveLatestBlock();

  let cursor = await readCursor(INDEXER_CURSOR_KEY);
  if (cursor === null) {
    const fromBlockEnv = process.env.INDEXER_FROM_BLOCK;
    const firstStart = fromBlockEnv
      ? BigInt(fromBlockEnv)
      : latestBlock > DEFAULT_LOG_SCAN_BLOCKS
        ? latestBlock - DEFAULT_LOG_SCAN_BLOCKS
        : 0n;
    // Seed from the old per-stream cursors: the lowest one, so no stream loses blocks (re-reading is harmless — every write is an idempotent upsert).
    let seed = firstStart - 1n;
    const legacy = (await Promise.all(LEGACY_CURSOR_KEYS.map((k) => readCursor(k)))).filter((c): c is bigint => c !== null);
    if (legacy.length === LEGACY_CURSOR_KEYS.length) {
      seed = legacy.reduce((min, c) => (c < min ? c : min));
    } else if (legacy.length > 0) {
      seed = legacy.reduce((min, c) => (c < min ? c : min), seed);
    }
    cursor = seed < -1n ? -1n : seed;
  }

  const excluded = new Set(
    [CONTRACTS.p2pEscrow, CONTRACTS.sendWithFee, CONTRACTS.tokenMessenger, CONTRACTS.fxEscrow, CONTRACTS.permit2]
      .filter((a): a is `0x${string}` => !!a)
      .map((a) => a.toLowerCase())
  );
  if (CONTRACTS.p2pEscrow) {
    try {
      const treasury = await publicClient.readContract({ address: CONTRACTS.p2pEscrow, abi: p2pEscrowAbi, functionName: "treasury" });
      if (treasury) excluded.add((treasury as string).toLowerCase());
    } catch {
      // treasury() unset/unreachable on this deployment — fine, just no exclusion for it.
    }
  }

  return { latestBlock, cursor, excluded };
}

/** Moves the single cursor forward. Call only AFTER the window's rows were written. */
export async function commitIndexerCursor(lastBlock: bigint): Promise<void> {
  await writeCursor(INDEXER_CURSOR_KEY, lastBlock);
}

/** The next window: at most 10 blocks, never past the latest block. */
export function nextIndexerWindow(run: IndexerRun): { fromBlock: bigint; toBlock: bigint } | null {
  const fromBlock = run.cursor + 1n;
  if (fromBlock > run.latestBlock) return null;
  const toBlock = fromBlock + LOG_CHUNK_BLOCKS - 1n > run.latestBlock ? run.latestBlock : fromBlock + LOG_CHUNK_BLOCKS - 1n;
  return { fromBlock, toBlock };
}

/**
 * Scans ONE window and returns only what gets a row:
 *  - trades: a P2P trade, once the offer has been taken (TradeLocked). Its
 *    row is the trade's current on-chain state, fetched by id.
 *  - deposits: an incoming USDC / EURC / cirBTC Transfer to a user Arc
 *    address (never to our own contracts or the treasury).
 * Nothing else is read, so Send, Swap and Top Up payments are never
 * indexed. No notifications of any kind are created here.
 *
 * Streams run one after another (never in parallel), one eth_getLogs per
 * stream. ANY error — a rate limit first of all — is logged and thrown as
 * IndexerStopError; the caller stops the run and leaves the cursor alone.
 */
export async function readIndexerWindow(
  run: IndexerRun,
  fromBlock: bigint,
  toBlock: bigint
): Promise<{ trades: TradeRowInput[]; deposits: DepositRowInput[] }> {
  const fail = (err: unknown, stream: string): never => {
    const message = err instanceof Error ? err.message : String(err);
    const rateLimited = RATE_LIMIT_ERROR_PATTERN.test(message);
    console.warn(
      `[indexer] ${rateLimited ? "RATE LIMITED" : "scan failed"} on ${stream} ${fromBlock}-${toBlock}; cursor stays at ${run.cursor}, stopping this run:`,
      message
    );
    throw new IndexerStopError(message, rateLimited, fromBlock, toBlock);
  };

  const tradeIds = new Set<number>();
  const deposits: DepositRowInput[] = [];

  try {
    if (CONTRACTS.p2pEscrow) {
      const logs = await publicClient
        .getContractEvents({ address: CONTRACTS.p2pEscrow, abi: p2pEscrowAbi, eventName: "TradeLocked", fromBlock, toBlock })
        .catch((e) => fail(e, "p2p:TradeLocked"));
      for (const log of logs as any[]) tradeIds.add(Number(log.args.tradeId));
      await sleep(INTER_CALL_SLEEP_MS);
    }

    for (const symbol of Object.keys(TOKENS) as TokenSymbol[]) {
      const address = TOKENS[symbol].address;
      if (!address) continue;
      const logs = await publicClient
        .getContractEvents({ address, abi: erc20TransferEventAbi, eventName: "Transfer", fromBlock, toBlock })
        .catch((e) => fail(e, `deposit:${symbol}`));
      for (const l of logs as any[]) {
        if (run.excluded.has((l.args.to as string).toLowerCase())) continue;
        deposits.push({
          tx_hash: l.transactionHash as string,
          log_index: Number(l.logIndex),
          token_address: address,
          token_symbol: symbol,
          from_address: l.args.from as string,
          to_address: l.args.to as string,
          amount: (l.args.value as bigint).toString(),
          block_number: (l.blockNumber as bigint).toString(),
        });
      }
      await sleep(INTER_CALL_SLEEP_MS);
    }

    const trades = tradeIds.size > 0 ? await readTradesByIds(Array.from(tradeIds)).catch((e) => fail(e, "p2p:trade-read")) : [];
    return { trades, deposits };
  } catch (err) {
    if (err instanceof IndexerStopError) throw err;
    return fail(err, "window");
  }
}
