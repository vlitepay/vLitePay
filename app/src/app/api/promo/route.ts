import { NextResponse } from "next/server";
import { getActivePromo } from "@/lib/supabase-promo";

export const dynamic = "force-dynamic";

/**
 * GET /api/promo -> { promo: { title, body, ctaLabel, ctaHref, version } | null }
 * Public, read-only. null whenever no promo is enabled (or Supabase isn't configured) — Home then shows nothing.
 */
export async function GET() {
  const promo = await getActivePromo();
  return NextResponse.json({ promo }, { headers: { "Cache-Control": "no-store" } });
}
