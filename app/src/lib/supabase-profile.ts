import { supabase } from "@/lib/supabase";
import type { PublicProfileRow } from "@/lib/types/database";

/** The only columns a public read may select (matches public.profiles_public). Never "*", never email, never bank_details. */
const PUBLIC_PROFILE_COLUMNS = "id, wallet_address, avatar_url, bio, socials, created_at, updated_at";

/**
 * READ-ONLY foundation helper. Looks up a single profile row by wallet
 * address. No write/upsert logic exists yet — that will live in a future
 * service-role API route (using lib/supabase-admin.ts) once wallet
 * ownership verification is built.
 *
 * Uses the anon client (lib/supabase.ts), not the admin client — this is a
 * plain PUBLIC read, so it goes through the `public.profiles_public` view
 * (id, wallet_address, avatar_url, bio, socials, created_at, updated_at) and
 * never touches the base `profiles` table: no email, no bank_details. Server
 * code that genuinely needs the email reads it with the service role instead
 * (lib/supabase-profile-write.ts → getProfileEmail).
 *
 * Safe by construction:
 * - Returns `null` if Supabase isn't configured (missing env vars).
 * - Returns `null` if no row matches (table empty, or wallet unknown).
 * - Returns `null` (and logs a warning) on any query error, rather than
 *   throwing — callers can treat "no profile yet" and "Supabase currently
 *   unavailable" the same way: fall back to local/Zustand state.
 *
 * wallet_address is compared lowercased to match useProfileStore's
 * existing per-address keying convention. Future write logic must be
 * consistent about storing addresses lowercased for this to keep working.
 */
export async function getProfileByWallet(
  walletAddress: string
): Promise<PublicProfileRow | null> {
  if (!supabase || !walletAddress) {
    return null;
  }

  // `profiles_public` is a view the generated Database type doesn't list yet, so the table name is cast; the columns are explicit.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("profiles_public")
    .select(PUBLIC_PROFILE_COLUMNS)
    .eq("wallet_address", walletAddress.toLowerCase())
    .maybeSingle();

  if (error) {
    console.warn("[supabase-profile] getProfileByWallet failed:", error.message);
    return null;
  }

  return (data as PublicProfileRow | null) ?? null;
}

/**
 * READ-ONLY, batched. Looks up avatar_url for many wallet addresses in a
 * single query — used by P2P offer lists, where resolving each merchant's
 * avatar individually (one request per card) would mean N round trips
 * instead of one. Same anon client, same public-SELECT RLS policy, same
 * safe-by-construction contract as getProfileByWallet above (never throws,
 * returns an empty map on any failure so callers just fall back to
 * initials for every address rather than erroring).
 *
 * Returns a map keyed by lowercased wallet address -> avatar_url (only
 * present for wallets that actually have one set; addresses with no
 * profile row, or a profile with no avatar, are simply absent from the
 * returned map — callers should treat a missing key the same as `null`).
 */
export async function getAvatarsByWallets(
  walletAddresses: string[]
): Promise<Record<string, string>> {
  const unique = Array.from(new Set(walletAddresses.filter(Boolean).map((a) => a.toLowerCase())));
  if (!supabase || unique.length === 0) {
    return {};
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from("profiles_public")
    .select("wallet_address, avatar_url")
    .in("wallet_address", unique);

  if (error) {
    console.warn("[supabase-profile] getAvatarsByWallets failed:", error.message);
    return {};
  }

  const result: Record<string, string> = {};
  for (const row of (data ?? []) as Array<{ wallet_address: string; avatar_url: string | null }>) {
    if (row.avatar_url) result[row.wallet_address] = row.avatar_url;
  }
  return result;
}
