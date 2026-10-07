import { NextRequest, NextResponse } from "next/server";
import { getDeletedOfferIds, markOfferDeleted } from "@/lib/supabase-deleted-offers";

/**
 * GET  /api/merchant/deleted-offers?merchant=0x…   -> { ids: string[] }
 * POST /api/merchant/deleted-offers { merchant, offerId } -> { ok: true }
 *
 * The per-merchant "hidden from MyShop" list that follows a merchant across
 * devices (see lib/supabase-deleted-offers.ts). Both fail soft: the client
 * keeps its local hide either way, so an unavailable Supabase never blocks
 * Delete or MyShop.
 */
export async function GET(req: NextRequest) {
  const merchant = req.nextUrl.searchParams.get("merchant") ?? "";
  const ids = await getDeletedOfferIds(merchant);
  if (ids === null) return NextResponse.json({ ids: [] });
  return NextResponse.json({ ids });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const merchant = typeof body?.merchant === "string" ? body.merchant : "";
  const offerId = typeof body?.offerId === "string" ? body.offerId : "";
  if (!merchant || !offerId) {
    return NextResponse.json({ error: "merchant and offerId are required" }, { status: 400 });
  }

  const result = await markOfferDeleted(merchant, offerId);
  if (result === "forbidden") {
    return NextResponse.json({ error: "Offer is not a paused offer of this merchant" }, { status: 403 });
  }
  if (result === "error") {
    return NextResponse.json({ error: "Could not save" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
