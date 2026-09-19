"use client";

import { useEffect, useState } from "react";
import { ReloadlyBiller } from "@/lib/types/reloadly";

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:4000";

function describeBillersError(status: number | null, detail: unknown): string {
  const detailMessage =
    typeof detail === "string"
      ? detail
      : detail && typeof detail === "object" && typeof (detail as any).message === "string"
        ? (detail as any).message
        : detail
          ? JSON.stringify(detail)
          : null;
  const statusPart = status != null ? `(${status}) ` : "";
  return detailMessage ? `Utilities API error ${statusPart}${detailMessage}` : `Utilities API error ${statusPart}`.trim();
}

/**
 * Mirrors useReloadlyTvBillers.ts, but against GET
 * /airtime/electricity/billers (type=ELECTRICITY_BILL_PAYMENT). Always
 * shown on the topup page regardless of result — see app/topup/page.tsx.
 *
 * A genuine request failure is surfaced with the backend's actual upstream
 * status + Reloadly/body message (see routes/reloadly.ts's
 * { error, status, detail } shape), not a generic line.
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
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          // eslint-disable-next-line no-console
          console.log(`[useReloadlyElectricityBillers] GET ${url} -> ${res.status}`, body);
          if (!cancelled) {
            setError(describeBillersError(body?.status ?? res.status, body?.detail ?? body?.error));
            setBillers([]);
          }
          return;
        }
        const data = await res.json();
        const list: ReloadlyBiller[] = Array.isArray(data) ? data : data.content ?? [];
        // eslint-disable-next-line no-console
        console.log(`[useReloadlyElectricityBillers] GET ${url} -> ${res.status}, content.length=${list.length}`);
        if (!cancelled) setBillers(list);
      } catch (err: any) {
        // eslint-disable-next-line no-console
        console.log(`[useReloadlyElectricityBillers] GET ${url} -> network error:`, err?.message ?? err);
        if (!cancelled) {
          setError(describeBillersError(null, err?.message ?? "Network error reaching the backend"));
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
