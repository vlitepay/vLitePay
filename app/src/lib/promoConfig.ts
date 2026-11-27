/** Home promo: shared shape + validation (used by the API routes and the admin form). No server-only imports. */

export type PromoBgMode = "gradient" | "image";

export interface PromoConfig {
  enabled: boolean;
  title: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  /** "gradient" = the app's cyan-purple (default); "image" = bgImageUrl behind the card. */
  bgMode: PromoBgMode;
  bgImageUrl: string;
}

export interface PublicPromo {
  title: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  bgMode: PromoBgMode;
  bgImageUrl: string;
  /** updated_at of the saved promo — the local "dismissed" flag is keyed to it, so an edited promo shows again. */
  version: string;
}

export const PROMO_LIMITS = { title: 60, body: 200, ctaLabel: 24, ctaHref: 200 } as const;

/** CTA target: an internal path ("/transfer", "/p2p", "/topup", …) or an https URL. Never protocol-relative ("//"), http, javascript:, etc. */
export function isSafeCtaHref(href: string): boolean {
  if (!href) return true;
  if (href.startsWith("/")) return !href.startsWith("//") && !href.includes("\\");
  try {
    return new URL(href).protocol === "https:";
  } catch {
    return false;
  }
}

export function isInternalHref(href: string): boolean {
  return href.startsWith("/") && !href.startsWith("//");
}

/** Cleans admin input; returns an error message instead of a config when something is off. */
export function parsePromoInput(raw: unknown): { ok: true; value: PromoConfig } | { ok: false; error: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const value: PromoConfig = {
    enabled: r.enabled === true,
    title: str(r.title),
    body: str(r.body),
    ctaLabel: str(r.ctaLabel),
    ctaHref: str(r.ctaHref),
    bgMode: r.bgMode === "image" ? "image" : "gradient",
    bgImageUrl: str(r.bgImageUrl),
  };
  if (value.bgImageUrl.length > PROMO_LIMITS.ctaHref) return { ok: false, error: "Image address is too long" };
  if (value.bgMode === "image") {
    if (!value.bgImageUrl) return { ok: false, error: "Add an image address, or switch back to the cyan-purple background" };
    if (!isSafeCtaHref(value.bgImageUrl)) return { ok: false, error: "Image must be an https:// address or an internal path like /marketing/promo.webp" };
  }
  if (value.title.length > PROMO_LIMITS.title) return { ok: false, error: `Title is limited to ${PROMO_LIMITS.title} characters` };
  if (value.body.length > PROMO_LIMITS.body) return { ok: false, error: `Body is limited to ${PROMO_LIMITS.body} characters` };
  if (value.ctaLabel.length > PROMO_LIMITS.ctaLabel) return { ok: false, error: `Button label is limited to ${PROMO_LIMITS.ctaLabel} characters` };
  if (value.ctaHref.length > PROMO_LIMITS.ctaHref) return { ok: false, error: "Link is too long" };
  if (!isSafeCtaHref(value.ctaHref)) return { ok: false, error: "Link must be an internal path like /transfer or an https:// URL" };
  if ((value.ctaLabel && !value.ctaHref) || (value.ctaHref && !value.ctaLabel)) {
    return { ok: false, error: "Set both the button label and the link, or neither" };
  }
  if (value.enabled && !value.title) return { ok: false, error: "A title is required to turn the promo on" };
  return { ok: true, value };
}
