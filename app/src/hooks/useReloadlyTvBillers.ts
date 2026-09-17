"use client";

import { useEffect, useState } from "react";
import { ReloadlyBiller } from "@/lib/types/reloadly";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

/**
 * Mirrors useReloadlyOperators.ts, but against GET /airtime/tv/billers
 * (Reloadly's Utility Payments API — a different audience/host than the
 * Topups API operators call, see backend/src/services/reloadlyClient.ts).
 * An empty result for a given country is a normal, valid outcome (not
 * surfaced as `error`) — the topup page always shows the TV tab regardless,
 * and TvBillerSelector shows one inline line for either an empty or a
 * failed result, rather than the tab disappearing.
 */
export function useReloadlyTvBillers(countryCode: string) {
  const [billers, setBillers] = useState<ReloadlyBiller[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      const url = `${BACKEND_URL}/airtime/tv/billers?countryCode=${countryCode}`;
      try {
        const res = await fetch(url);
        // eslint-disable-next-line no-console
        console.log(`[useReloadlyTvBillers] GET ${url} -> ${res.status}`);
        if (!res.ok) throw new Error(`Backend returned ${res.status}`);
        const data = await res.json();
        const list: ReloadlyBiller[] = Array.isArray(data) ? data : data.content ?? [];
        if (!cancelled) setBillers(list);
      } catch (err: any) {
        // eslint-disable-next-line no-console
        console.log(`[useReloadlyTvBillers] GET ${url} -> failed:`, err?.message ?? err);
        if (!cancelled) {
          setError("Top Up is temporary offline. Will be back soon.");
          setBillers([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [countryCode]);

  return { billers, loading, error };
}
