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
