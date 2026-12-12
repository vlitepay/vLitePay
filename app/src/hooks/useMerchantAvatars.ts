"use client";

import { useEffect, useMemo, useState } from "react";

/**
 * Resolves avatars for wallet addresses via Supabase (GET /api/profile/batch).
 * Shared by P2P OfferCards, Accept sheet, Search, and Send recipient.
 *
 * Persistence (survives refresh):
 *   1. Module Map — instant within the same tab session
 *   2. localStorage — warm after reload / new tab (URL strings only; never data: blobs)
 *   3. Network batch only for unknown or stale keys
 *
 * A known URL is always returned on the first render when present in cache,
 * even if a background revalidation is queued. Callers show initials only
 * when there is no URL entry yet.
 */

type Entry = { url: string | null; t: number };

const STORAGE_KEY = "vlitepay-merchant-avatars-v2";
const LEGACY_STORAGE_KEY = "vlitepay-merchant-avatars-v1";
/** Known avatars: revalidate at most once a day; still shown immediately from cache. */
const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
/** "No avatar" misses: re-check sooner so a freshly uploaded photo appears. */
const MISSING_TTL_MS = 30 * 60 * 1000;
const MAX_PERSISTED = 300;

const cache = new Map<string, Entry>();
const inflight = new Set<string>();
const listeners = new Set<() => void>();
let persistedLoaded = false;

function loadPersisted() {
  if (persistedLoaded || typeof window === "undefined") return;
  persistedLoaded = true;
  try {
    let raw = window.localStorage.getItem(STORAGE_KEY);
    // One-time migrate from v1 if v2 is empty.
    if (!raw) {
      const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacy) {
        raw = legacy;
        window.localStorage.setItem(STORAGE_KEY, legacy);
      }
    }
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, Entry>;
    for (const [addr, e] of Object.entries(parsed)) {
      if (!e || typeof e.t !== "number") continue;
      // Accept string URL or explicit null ("no avatar").
      if (e.url === null || (typeof e.url === "string" && e.url && !e.url.startsWith("data:"))) {
        if (!cache.has(addr)) cache.set(addr, { url: e.url, t: e.t });
      }
    }
  } catch {
    // Corrupt/blocked storage — start empty.
  }
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    const entries = Array.from(cache.entries())
      .filter(([, e]) => e.url === null || (typeof e.url === "string" && !e.url.startsWith("data:")))
      .sort((a, b) => b[1].t - a[1].t)
      .slice(0, MAX_PERSISTED);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Quota/blocked — memory cache still works.
  }
}

function isFresh(e: Entry) {
  return Date.now() - e.t < (e.url ? FOUND_TTL_MS : MISSING_TTL_MS);
}

/** Soft-warm the browser HTTP cache so <img> paints without a network wait. */
function warmImage(url: string) {
  if (typeof window === "undefined" || !url || url.startsWith("data:")) return;
  try {
    const img = new window.Image();
    img.decoding = "async";
    img.src = url;
  } catch {
    // ignore
  }
}

export function useMerchantAvatars(addresses: (string | undefined)[]): Record<string, string> {
  loadPersisted();
  const [version, setVersion] = useState(0);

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
    // Warm any already-known URLs first so the next paint hits disk/memory cache.
    for (const a of wanted) {
      const u = cache.get(a)?.url;
      if (u) warmImage(u);
    }

    const toFetch = wanted.filter((a) => {
      const e = cache.get(a);
      return (!e || !isFresh(e)) && !inflight.has(a);
    });
    if (toFetch.length === 0) return;

    toFetch.forEach((a) => inflight.add(a));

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
          if (url) warmImage(url);
        }
        persist();
        if (changed) listeners.forEach((l) => l());
      })
      .catch(() => {
        // Keep cached values; retry on next address-set change.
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);
}
