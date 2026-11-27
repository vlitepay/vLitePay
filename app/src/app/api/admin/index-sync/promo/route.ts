import { NextRequest, NextResponse } from "next/server";
import { parsePromoInput } from "@/lib/promoConfig";
import { getPromoConfig, savePromoConfig } from "@/lib/supabase-promo";

export const dynamic = "force-dynamic";

/**
 * Admin side of the Home promo.
 *   GET /api/admin/promo -> { config }   (full saved config, even while disabled)
 *   PUT /api/admin/promo { enabled, title, body, ctaLabel, ctaHref } -> { ok: true }
 *
 * Auth is the project's existing server-side admin secret, exactly like /api/admin/index-sync: the caller sends
 * INDEXER_SYNC_SECRET in the x-indexer-secret header. Unlike the indexer route (where the secret is optional), writing a promo
 * that every user will see requires it to be configured — with no secret set these routes refuse instead of being open.
 */
function authorize(req: NextRequest): NextResponse | null {
  const secret = process.env.INDEXER_SYNC_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Admin secret is not configured (INDEXER_SYNC_SECRET)" }, { status: 503 });
  }
  if (req.headers.get("x-indexer-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = authorize(req);
  if (denied) return denied;
  const config = await getPromoConfig();
  if (!config) return NextResponse.json({ error: "Promo storage is unavailable" }, { status: 503 });
  return NextResponse.json({ config });
}

export async function PUT(req: NextRequest) {
  const denied = authorize(req);
  if (denied) return denied;
  const body = await req.json().catch(() => null);
  const parsed = parsePromoInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const saved = await savePromoConfig(parsed.value);
  if (!saved) return NextResponse.json({ error: "Could not save" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
