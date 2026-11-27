import "server-only";
import { createPublicClient, http } from "viem";
import { arcRpcUrlServer } from "@/lib/arc-rpc";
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
 * strategy server-side. The event-driven part (the "streams" below) walks
 * small fixed block windows from a persisted cursor PER STREAM and reads
 * only: the P2PEscrow trade events (TradeLocked, FiatMarkedSent,
 * TradeReleased, TradeReleasedCrossChain — one address-filtered
 * eth_getLogs per window) and incoming USDC/EURC/cirBTC Transfers to user
 * addresses (one eth_getLogs per token per window) — NEVER from block 0
 * (Arc's public testnet RPC prunes history and rejects that outright). On a
 * rate limit (or any scan error) a stream logs it, stops, and leaves ITS
 * cursor where it is; it never skips ahead, and the other streams carry on.
 *
 * Same Arc Testnet publicClient construction already used in
 * lib/verify-trade-participant.ts, kept as its own instance here rather
 * than importing (that file doesn't export its client) — avoids touching
 * an already-working file for an unrelated feature.
 */

const ARC_RPC_URL = arcRpcUrlServer();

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
 * How far back a stream's FIRST scan starts if it has no persisted cursor
 * yet (and no consolidated "indexer:main" cursor to seed from) and
 * INDEXER_FROM_BLOCK isn't set — Arc's public testnet RPC prunes history, so
 * starting from block 0 fails outright with "pruned history unavailable"
 * rather than just being slow. Only relevant once per stream, ever.
 */
const DEFAULT_FIRST_SCAN_LOOKBACK_BLOCKS = 50_000n;

/**
 * eth_getLogs span. Arc's public testnet RPC is strict (wide ranges are rejected, and it rate-limits hard), and Alchemy's free tier
 * caps eth_getLogs at 10 blocks, so the default is 10. INDEXER_LOG_SCAN_BLOCKS may change it, but never above 50.
 */
const DEFAULT_LOG_SCAN_BLOCKS = 10;
const MAX_LOG_SCAN_BLOCKS = 50;

function logScanBlocks(): bigint {
  const raw = Number(process.env.INDEXER_LOG_SCAN_BLOCKS);
  const n = Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : DEFAULT_LOG_SCAN_BLOCKS;
  return BigInt(Math.min(n, MAX_LOG_SCAN_BLOCKS));
}

async function resolveLatestBlock(): Promise<bigint> {
  return publicClient.getBlockNumber();
}

function untypedAdmin(): SupabaseClient | null {
  const admin = getSupabaseAdmin();
  return admin ? (admin as unknown as SupabaseClient) : null;
}

/**
 * Persistent cursors (table: indexer_cursor — see supabase/indexer_cursor.sql, which already allows one row per stream key). Each
 * stream's last_block is the last block whose window was fully scanned AND whose rows were written. It only ever moves forward,
 * one finished window at a time, and is never advanced past a window that failed. Supabase not configured (no service-role key)
 * degrades safely: cursors can't persist, so every run behaves like a first run.
 */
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

async function writeCursor(key: string, lastBlock: bigint): Promise<boolean> {
  const admin = untypedAdmin();
  if (!admin) return false;
  try {
    const { error } = await admin
      .from("indexer_cursor")
      .upsert({ id: key, last_block: lastBlock.toString(), updated_at: new Date().toISOString() }, { onConflict: "id" });
    if (error) {
      console.warn(`[indexer-chain-reader] writeCursor(${key}) failed:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn(`[indexer-chain-reader] writeCursor(${key}) threw:`, err instanceof Error ? err.message : err);
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Stream-level stop. Thrown by readStreamWindow on ANY failure — a rate limit above all — and caught by the sync route, which ends
 * THAT stream's run right there (the other streams still run). Its cursor is NOT moved, so the next run retries this very window
 * first. There is no retry, no halving and no skip-ahead.
 */
export class IndexerStopError extends Error {
  constructor(
    message: string,
    public readonly rateLimited: boolean,
    public readonly fromBlock: bigint,
    public readonly toBlock: bigint,
    public readonly stream: string = ""
  ) {
    super(message);
    this.name = "IndexerStopError";
  }
}

/** Arc's public RPC's rate-limit signature. */
const RATE_LIMIT_ERROR_PATTERN = /rate.?limit|-32005|\b429\b/i;

/** Proactive pause between every eth_getLogs call. */
const INTER_CALL_SLEEP_MS = 400;

/** Pre-streams there was ONE cursor for everything; it is read once, only to seed a stream that has no cursor of its own yet. */
const CONSOLIDATED_CURSOR_KEY = "indexer:main";

/** The only P2PEscrow events this indexer reads — each names a tradeId whose current row is then re-read from the chain. */
const P2P_TRADE_EVENTS = new Set(["TradeLocked", "FiatMarkedSent", "TradeReleased", "TradeReleasedCrossChain"]);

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

/** One scan stream with its own cursor: the P2P trade events, or one token's incoming transfers. */
export interface IndexerStream {
  /** Cursor row id in indexer_cursor, e.g. "indexer:p2p:escrow" or "indexer:deposit:USDC". */
  id: string;
  kind: "p2p" | "deposit";
  token?: TokenSymbol;
  /** Last fully processed block; the next window starts at cursor + 1. */
  cursor: bigint;
}

export interface IndexerRun {
  latestBlock: bigint;
  streams: IndexerStream[];
  /** Addresses a Transfer must NOT be to (our own contracts, treasury, the zero address) so Send/Swap/Top Up/CCTP payments and burns aren't indexed as deposits. */
  excluded: Set<string>;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** Resolves the latest block, each stream's cursor, and the exclusion set — once per run. */
export async function prepareIndexerRun(): Promise<IndexerRun> {
  const latestBlock = await resolveLatestBlock();

  const fromBlockEnv = process.env.INDEXER_FROM_BLOCK;
  const firstStart = fromBlockEnv
    ? BigInt(fromBlockEnv)
    : latestBlock > DEFAULT_FIRST_SCAN_LOOKBACK_BLOCKS
      ? latestBlock - DEFAULT_FIRST_SCAN_LOOKBACK_BLOCKS
      : 0n;

  // A stream with no cursor of its own starts where the old single cursor got to (re-reading is harmless — every write is an
  // idempotent upsert), else at the first-scan default. The old per-event rows ("p2p:TradeLocked", "deposit:USDC", ...) are
  // deliberately NOT read: they are stale from before the single cursor and may point at pruned history.
  const consolidated = await readCursor(CONSOLIDATED_CURSOR_KEY);
  const seed = consolidated !== null ? consolidated : firstStart - 1n < -1n ? -1n : firstStart - 1n;

  const defs: Omit<IndexerStream, "cursor">[] = [];
  if (CONTRACTS.p2pEscrow) defs.push({ id: "indexer:p2p:escrow", kind: "p2p" });
  for (const symbol of Object.keys(TOKENS) as TokenSymbol[]) {
    if (TOKENS[symbol].address) defs.push({ id: `indexer:deposit:${symbol}`, kind: "deposit", token: symbol });
  }
  const streams: IndexerStream[] = await Promise.all(
    defs.map(async (d) => ({ ...d, cursor: (await readCursor(d.id)) ?? seed }))
  );

  const excluded = new Set(
    [CONTRACTS.p2pEscrow, CONTRACTS.sendWithFee, CONTRACTS.tokenMessenger, CONTRACTS.fxEscrow, CONTRACTS.permit2, ZERO_ADDRESS]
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

  return { latestBlock, streams, excluded };
}

/** Moves ONE stream's cursor forward. Call only AFTER that window's rows were written. Returns false if it could not be saved. */
export async function commitStreamCursor(stream: IndexerStream, lastBlock: bigint): Promise<boolean> {
  const saved = await writeCursor(stream.id, lastBlock);
  if (saved) stream.cursor = lastBlock;
  return saved;
}

/**
 * The stream's next window: concrete fromBlock and toBlock, toBlock = min(from + span - 1, latest) — never a bare "latest", never
 * wider than INDEXER_LOG_SCAN_BLOCKS (default 10, hard max 50). null when the stream is caught up.
 */
export function nextStreamWindow(run: IndexerRun, stream: IndexerStream): { fromBlock: bigint; toBlock: bigint } | null {
  const fromBlock = stream.cursor + 1n;
  if (fromBlock > run.latestBlock) return null;
  const span = logScanBlocks();
  const toBlock = fromBlock + span - 1n > run.latestBlock ? run.latestBlock : fromBlock + span - 1n;
  return { fromBlock, toBlock };
}

/**
 * Scans ONE window of ONE stream and returns only what gets a row:
 *  - p2p: every trade named by TradeLocked / FiatMarkedSent / TradeReleased / TradeReleasedCrossChain in the window (one
 *    address-filtered eth_getLogs on the escrow, decoded here). The row is the trade's current on-chain state, fetched by id.
 *  - deposit: an incoming USDC / EURC / cirBTC Transfer to a user Arc address (never to our own contracts, the treasury or the zero address).
 * Nothing else is read, so offers, disputes, merchant applications and Send/Swap/Top Up/CCTP payments are never indexed. No
 * notifications of any kind are created here.
 *
 * ANY error — a rate limit first of all — is logged and thrown as IndexerStopError; the caller stops this stream and leaves its cursor alone.
 */
export async function readStreamWindow(
  run: IndexerRun,
  stream: IndexerStream,
  fromBlock: bigint,
  toBlock: bigint
): Promise<{ trades: TradeRowInput[]; deposits: DepositRowInput[] }> {
  const fail = (err: unknown, what: string): never => {
    const message = err instanceof Error ? err.message : String(err);
    const rateLimited = RATE_LIMIT_ERROR_PATTERN.test(message);
    console.warn(
      `[indexer] ${rateLimited ? "RATE LIMITED" : "scan failed"} on ${what} ${fromBlock}-${toBlock}; ${stream.id} cursor stays at ${stream.cursor}, stopping this stream:`,
      message
    );
    throw new IndexerStopError(message, rateLimited, fromBlock, toBlock, stream.id);
  };

  try {
    if (stream.kind === "p2p") {
      if (!CONTRACTS.p2pEscrow) return { trades: [], deposits: [] };
      const logs = await publicClient
        .getContractEvents({ address: CONTRACTS.p2pEscrow, abi: p2pEscrowAbi, fromBlock, toBlock })
        .catch((e) => fail(e, "p2p:escrow-events"));
      await sleep(INTER_CALL_SLEEP_MS);
      const tradeIds = new Set<number>();
      for (const log of logs as any[]) {
        if (P2P_TRADE_EVENTS.has(log.eventName) && log.args?.tradeId !== undefined) tradeIds.add(Number(log.args.tradeId));
      }
      const trades = tradeIds.size > 0 ? await readTradesByIds(Array.from(tradeIds)).catch((e) => fail(e, "p2p:trade-read")) : [];
      return { trades, deposits: [] };
    }

    const symbol = stream.token as TokenSymbol;
    const address = TOKENS[symbol].address;
    if (!address) return { trades: [], deposits: [] };
    const logs = await publicClient
      .getContractEvents({ address, abi: erc20TransferEventAbi, eventName: "Transfer", fromBlock, toBlock })
      .catch((e) => fail(e, `deposit:${symbol}`));
    await sleep(INTER_CALL_SLEEP_MS);
    const deposits: DepositRowInput[] = [];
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
    return { trades: [], deposits };
  } catch (err) {
    if (err instanceof IndexerStopError) throw err;
    return fail(err, stream.id);
  }
}
