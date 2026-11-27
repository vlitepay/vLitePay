import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import type { PromoConfig, PublicPromo } from "@/lib/promoConfig";

/**
 * SERVER-ONLY. The single Home promo (table: home_promo — see supabase/home_promo.sql, one row with id = 'active'). Not in the
 * generated Database type, so this uses the same untyped escape hatch as lib/supabase-indexer.ts. Every function fails soft
 * (null / false) so an unavailable Supabase just means "no promo" on Home.
 */

const ROW_ID = "active";

function untypedAdmin(): SupabaseClient | null {
  const admin = getSupabaseAdmin();
  return admin ? (admin as unknown as SupabaseClient) : null;
}

/** What Home shows: the promo only while it is enabled and has a title, else null. */
export async function getActivePromo(): Promise<PublicPromo | null> {
  const admin = untypedAdmin();
  if (!admin) return null;
  const { data, error } = await admin.from("home_promo").select("*").eq("id", ROW_ID).maybeSingle();
  if (error) {
    console.warn("[supabase-promo] read failed:", error.message);
    return null;
  }
  const row = data as any;
  if (!row || !row.enabled || !row.title) return null;
  return {
    title: row.title,
    body: row.body ?? "",
    ctaLabel: row.cta_label ?? "",
    ctaHref: row.cta_href ?? "",
    bgMode: row.bg_mode === "image" && row.bg_image_url ? "image" : "gradient",
    bgImageUrl: row.bg_mode === "image" ? (row.bg_image_url ?? "") : "",
    version: String(row.updated_at),
  };
}

/** The saved config as the admin edits it (including while disabled). */
export async function getPromoConfig(): Promise<(PromoConfig & { updatedAt: string | null }) | null> {
  const admin = untypedAdmin();
  if (!admin) return null;
  const { data, error } = await admin.from("home_promo").select("*").eq("id", ROW_ID).maybeSingle();
  if (error) {
    console.warn("[supabase-promo] config read failed:", error.message);
    return null;
  }
  const row = data as any;
  if (!row) return { enabled: false, title: "", body: "", ctaLabel: "", ctaHref: "", bgMode: "gradient", bgImageUrl: "", updatedAt: null };
  return {
    enabled: !!row.enabled,
    title: row.title ?? "",
    body: row.body ?? "",
    ctaLabel: row.cta_label ?? "",
    ctaHref: row.cta_href ?? "",
    bgMode: row.bg_mode === "image" ? "image" : "gradient",
    bgImageUrl: row.bg_image_url ?? "",
    updatedAt: row.updated_at ? String(row.updated_at) : null,
  };
}

export async function savePromoConfig(config: PromoConfig): Promise<boolean> {
  const admin = untypedAdmin();
  if (!admin) return false;
  const { error } = await admin.from("home_promo").upsert(
    {
      id: ROW_ID,
      enabled: config.enabled,
      title: config.title,
      body: config.body,
      cta_label: config.ctaLabel,
      cta_href: config.ctaHref,
      bg_mode: config.bgMode,
      bg_image_url: config.bgImageUrl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" }
  );
  if (error) {
    console.warn("[supabase-promo] save failed:", error.message);
    return false;
  }
  return true;
}
