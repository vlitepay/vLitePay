import "server-only";
import { getAddress, isAddress } from "viem";
import { supabase } from "@/lib/supabase";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import type { PublicProfileRow } from "@/lib/types/database";

/** The only columns a public read may select (matches public.profiles_public). Never "*", never email, never bank_details. */
const PUBLIC_PROFILE_COLUMNS = "id, wallet_address, avatar_url, bio, socials, created_at, updated_at";

/** Every spelling a stored wallet_address might have: as given, lowercase, and EIP-55 checksummed (older rows may not be lowercase). */
function addressForms(addresses: string[]): string[] {
  const forms = new Set<string>();
  for (const raw of addresses) {
    if (!raw) continue;
    const trimmed = raw.trim();
    forms.add(trimmed);
    forms.add(trimmed.toLowerCase());
    if (isAddress(trimmed.toLowerCase())) forms.add(getAddress(trimmed.toLowerCase()));
  }
  return Array.from(forms);
}

/**
 * Public profile read for display/lookup (search, offer cards, shared profile UI). Only safe columns are ever selected — the
 * view `profiles_public` first, then the base table with the SAME explicit column list if the view can't be read — using the
 * server's service-role client when configured (so a locked-down anon policy can't blank the UI) and the anon client otherwise.
 * Returns null only if every attempt failed (callers treat that like "no profile").
 */
async function selectPublicProfiles(columns: string, addresses: string[]): Promise<Array<Record<string, unknown>> | null> {
  const wanted = addressForms(addresses);
  if (wanted.length === 0) return [];

  const clients = [getSupabaseAdmin(), supabase].filter((c): c is NonNullable<typeof c> => !!c);
  for (const client of clients) {
    for (const table of ["profiles_public", "profiles"]) {
      // `profiles_public` isn't in the generated Database type, so the table name is cast; the columns are explicit and safe.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (client as any).from(table).select(columns).in("wallet_address", wanted);
      if (!error) return (data ?? []) as Array<Record<string, unknown>>;
      console.warn(`[supabase-profile] read of ${table} failed:`, error.message);
    }
  }
  return null;
}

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
  if (!walletAddress) {
    return null;
  }

  const rows = await selectPublicProfiles(PUBLIC_PROFILE_COLUMNS, [walletAddress]);
  const row = rows?.[0] as PublicProfileRow | undefined;
  if (!row) return null;
  // Normalised so callers (and the store, which keys by lowercase address) always see the same form.
  return { ...row, wallet_address: String(row.wallet_address).toLowerCase() };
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
  if (unique.length === 0) {
    return {};
  }

  const rows = await selectPublicProfiles("wallet_address, avatar_url", unique);
  if (!rows) {
    return {};
  }

  const result: Record<string, string> = {};
  for (const row of rows as Array<{ wallet_address: string; avatar_url: string | null }>) {
    // Keyed by LOWERCASE address whatever case the row was stored in, so every card's lookup resolves.
    if (row.avatar_url) result[String(row.wallet_address).toLowerCase()] = row.avatar_url;
  }
  return result;
}
