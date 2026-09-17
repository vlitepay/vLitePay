"use client";

import { useEffect, useState } from "react";
import { ReloadlyBiller } from "@/lib/types/reloadly";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

/**
 * Mirrors useReloadlyTvBillers.ts, but against GET
 * /airtime/electricity/billers (type=ELECTRICITY_BILL_PAYMENT). Unlike TV,
 * an empty result here DOES hide the Electricity tab on the topup page —
 * see app/topup/page.tsx's showElectricity.
 */
export function useReloadlyElectricityBillers(countryCode: string) {
  const [billers, setBillers] = useState<ReloadlyBiller[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      const url = `${BACKEND_URL}/airtime/electricity/billers?countryCode=${countryCode}`;
      try {
        const res = await fetch(url);
        // eslint-disable-next-line no-console
        console.log(`[useReloadlyElectricityBillers] GET ${url} -> ${res.status}`);
        if (!res.ok) throw new Error(`Backend returned ${res.status}`);
        const data = await res.json();
        const list: ReloadlyBiller[] = Array.isArray(data) ? data : data.content ?? [];
        if (!cancelled) setBillers(list);
      } catch (err: any) {
        // eslint-disable-next-line no-console
        console.log(`[useReloadlyElectricityBillers] GET ${url} -> failed:`, err?.message ?? err);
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
