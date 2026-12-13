import { TOKENS, type TokenSymbol } from "@/lib/constants";

const USERNAME_RE = /^[a-z0-9_]{3,32}$/;
const MAX_NOTE = 140;

export function isValidUsername(name: string): boolean {
  return USERNAME_RE.test(name);
}

/** Public site origin for links people share. NEXT_PUBLIC_APP_URL wins; otherwise the page's own origin. */
export function appOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  return typeof window !== "undefined" ? window.location.origin : "";
}

/** "https://app.vlitepay.com/@ada?amount=5&token=EURC&note=Lunch". USDC is the default, so it is left out of the link. */
export function buildPayLink(opts: { username: string; amount?: string; token?: TokenSymbol; note?: string }): string {
  const params = new URLSearchParams();
  const amount = Number(opts.amount);
  if (opts.amount && Number.isFinite(amount) && amount > 0) params.set("amount", String(opts.amount).trim());
  if (opts.token && opts.token !== "USDC") params.set("token", opts.token);
  const note = opts.note?.trim().slice(0, MAX_NOTE);
  if (note) params.set("note", note);
  const query = params.toString();
  return `${appOrigin()}/@${opts.username}${query ? `?${query}` : ""}`;
}

/** Reads a pay link's query string defensively: anything invalid is dropped, never trusted. */
export function parsePayParams(search: URLSearchParams): { amount: string | null; token: TokenSymbol | null; note: string | null } {
  const rawAmount = search.get("amount");
  const amountNum = Number(rawAmount);
  const amount = rawAmount && Number.isFinite(amountNum) && amountNum > 0 && amountNum < 1e12 ? String(amountNum) : null;
  const rawToken = search.get("token");
  const token = rawToken && rawToken in TOKENS ? (rawToken as TokenSymbol) : null;
  const note = search.get("note")?.trim().slice(0, MAX_NOTE) || null;
  return { amount, token, note };
}

export type ParsedPayInput = {
  username: string;
  amount: string | null;
  token: TokenSymbol | null;
  note: string | null;
} | null;

/**
 * Accepts a full pay URL, path, or bare @username / username and returns
 * the username + optional amount/token/note. Returns null when nothing
 * usable can be extracted (caller shows "Pay link not found" after resolve).
 */
export function parsePayInput(raw: string): ParsedPayInput {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let username = "";
  let search = new URLSearchParams();

  // Full URL: https://app.vlitepay.com/@ada?amount=5
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const u = new URL(trimmed);
      search = u.searchParams;
      const path = u.pathname.replace(/\/+$/, "");
      // /@name or /pay/name
      const at = path.match(/^\/@([a-z0-9_]{3,32})$/i);
      const pay = path.match(/^\/pay\/([a-z0-9_]{3,32})$/i);
      username = (at?.[1] ?? pay?.[1] ?? "").toLowerCase();
    }
  } catch {
    // fall through to other shapes
  }

  if (!username) {
    // Path-only: /@ada?amount=5 or /pay/ada
    const pathMatch = trimmed.match(/^(?:https?:\/\/[^/]+)?(\/(?:@|pay\/)[a-z0-9_]{3,32})(?:\?.*)?$/i);
    if (pathMatch) {
      try {
        const u = new URL(trimmed.startsWith("http") ? trimmed : `https://local.invalid${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`);
        search = u.searchParams;
        const path = u.pathname;
        username = (path.match(/\/@([a-z0-9_]{3,32})$/i)?.[1] ?? path.match(/\/pay\/([a-z0-9_]{3,32})$/i)?.[1] ?? "").toLowerCase();
      } catch {
        /* ignore */
      }
    }
  }

  if (!username) {
    // Bare @name or name (optional query after ?)
    const bare = trimmed.match(/^@?([a-z0-9_]{3,32})(?:\?(.*))?$/i);
    if (bare) {
      username = bare[1].toLowerCase();
      if (bare[2]) search = new URLSearchParams(bare[2]);
    }
  }

  if (!isValidUsername(username)) return null;
  const { amount, token, note } = parsePayParams(search);
  return { username, amount, token, note };
}
