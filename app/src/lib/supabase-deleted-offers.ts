import "server-only";
import { createPublicClient, http, isAddress } from "viem";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { arcTestnet, CONTRACTS } from "@/lib/constants";
import { p2pEscrowAbi } from "@/lib/abi/p2pEscrow";

/**
 * SERVER-ONLY. Per-merchant "deleted from MyShop" offer ids (table:
 * merchant_deleted_offers — see supabase/merchant_deleted_offers.sql). The
 * offer itself is untouched on-chain; Delete is still just pauseOffer.
 *
 * The table isn't in the generated Database type, so this uses the same
 * untyped escape hatch as lib/supabase-indexer.ts.
 */

const ARC_RPC_URL =
  process.env.ARC_RPC_URL || process.env.NEXT_PUBLIC_ARC_RPC_URL || "https://rpc.testnet.arc.network";

const publicClient = createPublicClient({
  chain: arcTestnet,
  transport: http(ARC_RPC_URL),
});

function untypedAdmin(): SupabaseClient | null {
  const admin = getSupabaseAdmin();
  return admin ? (admin as unknown as SupabaseClient) : null;
}

export async function getDeletedOfferIds(merchant: string): Promise<string[] | null> {
  const admin = untypedAdmin();
  if (!admin || !isAddress(merchant)) return null;

  const { data, error } = await admin
    .from("merchant_deleted_offers")
    .select("offer_id")
    .eq("merchant_address", merchant.toLowerCase());

  if (error) {
    console.warn("[supabase-deleted-offers] read failed:", error.message);
    return null;
  }
  return (data ?? []).map((r: { offer_id: number | string }) => String(r.offer_id));
}

/**
 * Records the hide. There's no signature on this call (same low-stakes
 * stance as chat/evidence), so the on-chain state is the check: the offer
 * must really belong to `merchant` AND already be paused/inactive — i.e.
 * only something the merchant's own Delete (pauseOffer) could have left
 * behind. A live offer can never be hidden from MyShop this way.
 */
export async function markOfferDeleted(merchant: string, offerId: string): Promise<"ok" | "forbidden" | "error"> {
  const admin = untypedAdmin();
  if (!admin || !CONTRACTS.p2pEscrow || !isAddress(merchant) || !/^\d+$/.test(offerId)) return "error";

  try {
    const read = async () =>
      (await publicClient.readContract({
        address: CONTRACTS.p2pEscrow,
        abi: p2pEscrowAbi,
        functionName: "getOffer",
        args: [BigInt(offerId)],
      })) as { merchant?: string; paused?: boolean; active?: boolean };

    let offer = await read();
    // Delete's pauseOffer just confirmed on the merchant's side; this node may be a block behind. One re-read, then decide.
    if (!(offer.paused === true || offer.active === false)) {
      await new Promise((r) => setTimeout(r, 1500));
      offer = await read();
    }

    const ownsIt = offer.merchant?.toLowerCase() === merchant.toLowerCase();
    const wentOffline = offer.paused === true || offer.active === false;
    if (!ownsIt || !wentOffline) return "forbidden";
  } catch (err) {
    console.warn("[supabase-deleted-offers] on-chain check failed:", err instanceof Error ? err.message : err);
    return "error";
  }

  const { error } = await admin
    .from("merchant_deleted_offers")
    .upsert({ merchant_address: merchant.toLowerCase(), offer_id: offerId }, { onConflict: "merchant_address,offer_id" });

  if (error) {
    console.warn("[supabase-deleted-offers] write failed:", error.message);
    return "error";
  }
  return "ok";
}
