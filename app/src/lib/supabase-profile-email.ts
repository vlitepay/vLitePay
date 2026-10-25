import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { upsertProfile } from "@/lib/supabase-profile-write";
import type { PublicProfileRow } from "@/lib/types/database";

/**
 * SERVER-ONLY. Sets `profiles.email` for `walletAddress` — but ONLY if the
 * profile doesn't already have an email on file. Never overwrites an
 * existing value, never called with a fresh signature requirement (see the
 * route calling this, app/api/profile/email/route.ts, for the reasoning).
 *
 * This is deliberately idempotent and one-directional (null -> value, never
 * value -> different value) specifically so it's safe to call without the
 * signature step every other profile write requires: the worst case if this
 * were ever called with a wrong wallet/email pair is a wallet that has no
 * email yet getting one written incorrectly — annoying, not a compromise of
 * existing data (bank details, an already-set email, etc. are untouched
 * either way, since upsertProfile below only ever includes the `email` key).
 *
 * Returns the resulting profile row in its PUBLIC shape (never the email or bank_details — the caller's response goes back to the
 * browser), or `null` if Supabase is unavailable — never throws.
 */
export async function setProfileEmailIfMissing(
  walletAddress: string,
  email: string
): Promise<PublicProfileRow | null> {
  const admin = getSupabaseAdmin();
  if (!admin || !walletAddress) return null;

  // Service-role read of the base table (email is needed for the "already set?" check) — the email itself is never returned.
  const { data: existing, error } = await admin
    .from("profiles")
    .select("id, wallet_address, avatar_url, bio, socials, created_at, updated_at, email")
    .eq("wallet_address", walletAddress.toLowerCase())
    .maybeSingle();

  if (error) {
    console.warn("[supabase-profile-email] lookup failed:", error.message);
    return null;
  }

  if (existing?.email) {
    // already set — no-op, wallet keeps its existing email; hand back only the public columns
    const { email: _alreadySet, ...publicRow } = existing;
    void _alreadySet;
    return publicRow;
  }

  return upsertProfile(walletAddress, { email });
}
