"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3 } from "lucide-react";
import { AdminGate } from "@/components/admin/AdminGate";
import { useMerchantApplications } from "@/hooks/useMerchantApplications";
import { useExchangeRates } from "@/hooks/useExchangeRates";
import { TOKENS, type TokenSymbol } from "@/lib/constants";

interface ServerStats {
  trades: { active: number; completed: number; disputed: number; resolved: number; cancelled: number } | null;
  deposits: { total: number; last7d: number } | null;
  volume: { p2pCompleted: Record<string, string> | null; deposits: Record<string, string> | null };
  generatedAt: string;
}

function VolumeCard({ title, hint, volume, prices }: { title: string; hint: string; volume: Record<string, string> | null; prices: Record<TokenSymbol, number> | null }) {
  if (!volume) return <Unavailable what={title} />;
  const symbols = Object.keys(TOKENS) as TokenSymbol[];
  const usd = prices ? symbols.reduce((sum, s) => sum + (Number(volume[s]) || 0) * prices[s], 0) : null;
  return (
    <div className="glass-panel p-3.5 col-span-2 space-y-2">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-[11px] text-ink-muted">{hint}</p>
      </div>
      <div className="space-y-1">
        {symbols.map((s) => (
          <div key={s} className="flex justify-between text-sm">
            <span className="text-ink-muted">{s}</span>
            <span className="stat-mono">{Number(volume[s] ?? 0).toLocaleString(undefined, { maximumFractionDigits: 6 })}</span>
          </div>
        ))}
      </div>
      {usd !== null && (
        <div className="flex justify-between text-sm font-semibold border-t border-white/15 dark:border-white/5 pt-2">
          <span>≈ USD at current rates</span>
          <span className="stat-mono">{usd.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 })}</span>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="glass-panel p-3.5">
      <p className="stat-mono text-2xl font-bold leading-none">{typeof value === "number" ? value.toLocaleString() : value}</p>
      <p className="text-xs text-ink-muted mt-1.5">{label}</p>
      {hint && <p className="text-[11px] text-ink-muted mt-0.5">{hint}</p>}
    </div>
  );
}

function Unavailable({ what }: { what: string }) {
  return <div className="glass-panel p-4 text-sm text-ink-muted col-span-2">{what} unavailable right now.</div>;
}

/**
 * Admin -> Stats. Read-only numbers, nothing invented:
 *   - P2P trades and Deposits: counted on the server from the rows the indexer already saved (p2p_trades, wallet_deposits) through
 *     /api/admin/stats, which is guarded by the existing admin secret (INDEXER_SYNC_SECRET). The secret is typed here, used for
 *     the request only, never stored.
 *   - Merchants: the same hook the Merchant Management page uses (useMerchantApplications), so the numbers match that page.
 */
export default function AdminStatsPage() {
  const [secret, setSecret] = useState("");
  const [stats, setStats] = useState<ServerStats | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { rates } = useExchangeRates();
  // Only convert to USD with live prices — the static fallback prices are guesses, so without live rates the page shows per-token amounts only.
  const prices: Record<TokenSymbol, number> | null = rates.cryptoSource !== "fallback" ? rates.crypto : null;

  const { applications, isLoading: merchantsLoading, isError: merchantsError } = useMerchantApplications();
  const approved = applications.filter((a) => a.isApproved).length;
  const pending = applications.filter((a) => a.isPending).length;
  const rejectedOrRestricted = applications.filter((a) => !a.isApproved && !a.isPending).length;

  async function load() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/stats", { headers: { "x-indexer-secret": secret }, cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.error ?? "Could not load");
        return;
      }
      setStats(json as ServerStats);
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminGate>
      <div className="space-y-4 animate-slide-up pb-6">
        <Link href="/admin" className="flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink-light dark:hover:text-ink-dark">
          <ArrowLeft size={15} /> Back to admin
        </Link>
        <h1 className="font-display text-xl font-semibold flex items-center gap-2">
          <BarChart3 size={20} className="text-vlite-purple" /> Stats
        </h1>

        <div className="glass-panel p-4 space-y-2">
          <label className="text-xs text-ink-muted">Admin secret</label>
          <div className="flex gap-2">
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="INDEXER_SYNC_SECRET"
              autoComplete="off"
              className="flex-1 rounded-xl px-3 py-2 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
            />
            <button onClick={load} disabled={!secret || busy} className="btn-vlite-primary !py-2 !px-5 text-sm shrink-0">
              {busy ? "Loading…" : stats ? "Refresh" : "Load stats"}
            </button>
          </div>
          <p className="text-[11px] text-ink-muted">The same admin secret as the indexer sync. Used for this request only, never stored.</p>
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>

        <div>
          <h2 className="text-sm font-semibold text-ink-muted mb-2 px-1">P2P trades</h2>
          {!stats ? (
            <div className="glass-panel p-4 text-sm text-ink-muted">Load stats to see counts from the indexed trades.</div>
          ) : stats.trades ? (
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Active" value={stats.trades.active} hint="Locked or fiat marked" />
              <Stat label="Completed" value={stats.trades.completed} hint="Released" />
              <Stat label="Disputed" value={stats.trades.disputed} />
              <Stat label="Resolved" value={stats.trades.resolved} hint="Dispute resolved" />
              <Stat label="Cancelled" value={stats.trades.cancelled} />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Unavailable what="Trade counts" />
            </div>
          )}
          <p className="text-[11px] text-ink-muted mt-1.5 px-1">Counts the trades the indexer has saved so far; a trade it hasn't synced yet isn't included.</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-ink-muted mb-2 px-1">Merchants</h2>
          {merchantsLoading ? (
            <div className="glass-panel h-20 animate-pulse bg-white/40 dark:bg-white/5" />
          ) : merchantsError && applications.length === 0 ? (
            <div className="glass-panel p-4 text-sm text-ink-muted">Merchant counts unavailable right now.</div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Pending" value={pending} hint="Applications waiting" />
              <Stat label="Approved" value={approved} />
              <Stat label="Rejected or restricted" value={rejectedOrRestricted} hint="Applied, neither pending nor approved" />
            </div>
          )}
          <p className="text-[11px] text-ink-muted mt-1.5 px-1">Same source as Merchant Management.</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-ink-muted mb-2 px-1">Deposits</h2>
          {!stats ? (
            <div className="glass-panel p-4 text-sm text-ink-muted">Load stats to see indexed deposits.</div>
          ) : stats.deposits ? (
            <div className="grid grid-cols-2 gap-3">
              <Stat label="All time" value={stats.deposits.total} />
              <Stat label="Last 7 days" value={stats.deposits.last7d} hint="By when it was indexed" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <Unavailable what="Deposit counts" />
            </div>
          )}
          <p className="text-[11px] text-ink-muted mt-1.5 px-1">Incoming USDC, EURC and cirBTC transfers the indexer has saved.</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-ink-muted mb-2 px-1">Volume</h2>
          {!stats ? (
            <div className="glass-panel p-4 text-sm text-ink-muted">Load stats to see volume.</div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <VolumeCard title="P2P completed" hint="Crypto released in completed trades" volume={stats.volume?.p2pCompleted ?? null} prices={prices} />
              <VolumeCard title="Deposits" hint="Incoming transfers the indexer has saved" volume={stats.volume?.deposits ?? null} prices={prices} />
            </div>
          )}
          <p className="text-[11px] text-ink-muted mt-1.5 px-1">
            Only what is saved on the server. Send, Swap, Top Up, bridge and Earn volumes are not stored, so they are not included and no total across all app activity is shown.
          </p>
        </div>

        {stats && <p className="text-[11px] text-ink-muted text-center">Updated {new Date(stats.generatedAt).toLocaleTimeString()}</p>}
      </div>
    </AdminGate>
  );
}
