"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * Resolves avatars for a list of merchant wallet addresses via Supabase
 * (GET /api/profile/batch), NOT the local per-browser profile store — this
 * is what makes a merchant's uploaded avatar visible to every viewer
 * browsing P2P offers, not only the merchant viewing their own.
 *
 * Returns a map keyed by lowercased address -> avatar URL. An address with
 * no entry (not yet resolved, no profile, or no avatar set) means "show
 * the initials fallback" — callers should never treat a missing key as an
 * error state.
 *
 * Resolution order per address:
 *   1. Module-level cache (shared by every OfferCard and the Accept sheet in this tab) — already-known
 *      Supabase public URLs are returned on the very first render, no request, no initials flash.
 *   2. The same cache persisted in localStorage (found URLs only), so a reload or a new tab starts warm.
 *   3. Otherwise ONE batched request for just the addresses that are unknown or stale. Results land in the
 *      cache and every mounted consumer updates. A known URL older than FOUND_TTL_MS is still shown
 *      immediately while it is refreshed in the background.
 * Re-renders, search typing/filtering and re-mounting the list never re-fetch an address that is cached
 * and fresh, and an address already being fetched is never requested twice.
 */

type Entry = { url: string | null; t: number };

const STORAGE_KEY = "vlitepay-merchant-avatars-v1";
const FOUND_TTL_MS = 10 * 60 * 1000; // re-check a known avatar at most this often
const MISSING_TTL_MS = 2 * 60 * 1000; // re-check "no avatar" sooner, so a freshly uploaded one shows up
const MAX_PERSISTED = 200;

const cache = new Map<string, Entry>();
const inflight = new Set<string>();
const listeners = new Set<() => void>();
let persistedLoaded = false;

function loadPersisted() {
  if (persistedLoaded || typeof window === "undefined") return;
  persistedLoaded = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, Entry>;
    for (const [addr, e] of Object.entries(parsed)) {
      if (e && typeof e.t === "number" && typeof e.url === "string" && !cache.has(addr)) cache.set(addr, e);
    }
  } catch {
    // Corrupt/blocked storage — just start with an empty cache.
  }
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    const found = Array.from(cache.entries())
      // data: URLs can be huge — keep those in memory only.
      .filter(([, e]) => typeof e.url === "string" && !e.url.startsWith("data:"))
      .sort((a, b) => b[1].t - a[1].t)
      .slice(0, MAX_PERSISTED);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(found)));
  } catch {
    // Quota/blocked — the in-memory cache still works.
  }
}

function isFresh(e: Entry) {
  return Date.now() - e.t < (e.url ? FOUND_TTL_MS : MISSING_TTL_MS);
}

export function useMerchantAvatars(addresses: (string | undefined)[]): Record<string, string> {
  loadPersisted();
  const [version, setVersion] = useState(0);

  // Stable key so this only does work when the actual SET of addresses
  // changes, not on every render where a new array happens to be passed.
  const key = Array.from(new Set(addresses.filter((a): a is string => !!a).map((a) => a.toLowerCase())))
    .sort()
    .join(",");

  useEffect(() => {
    const onChange = () => setVersion((v) => v + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  useEffect(() => {
    const wanted = key ? key.split(",") : [];
    const toFetch = wanted.filter((a) => {
      const e = cache.get(a);
      return (!e || !isFresh(e)) && !inflight.has(a);
    });
    if (toFetch.length === 0) return;

    toFetch.forEach((a) => inflight.add(a));

    // Intentionally not cancelled on unmount: the result still warms the shared cache for the next screen.
    fetch(`/api/profile/batch?wallets=${encodeURIComponent(toFetch.join(","))}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!json?.avatars) return;
        const avatars = json.avatars as Record<string, string>;
        let changed = false;
        const now = Date.now();
        for (const a of toFetch) {
          const url = typeof avatars[a] === "string" && avatars[a] ? avatars[a] : null;
          if (cache.get(a)?.url !== url) changed = true;
          cache.set(a, { url, t: now });
        }
        persist();
        if (changed) listeners.forEach((l) => l());
      })
      .catch(() => {
        // Network/Supabase hiccup — leave whatever is cached (initials fallback for anything unresolved);
        // never surfaced as an error to the UI. The next change of the address set retries.
      })
      .finally(() => {
        toFetch.forEach((a) => inflight.delete(a));
      });
  }, [key]);

  return useMemo(() => {
    const out: Record<string, string> = {};
    for (const a of key ? key.split(",") : []) {
      const url = cache.get(a)?.url;
      if (url) out[a] = url;
    }
    return out;
    // `version` is the cache-changed signal; the cache itself lives outside React.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
}
