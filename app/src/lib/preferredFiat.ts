/**
 * Best-effort guess of the signed-in person's local fiat currency, used only to pick the default unit (token or fiat) in the
 * Accept offer sheet. Display default only: it never changes what is traded, and the person can switch either way.
 *
 * Sources, in order: a fiat currency they already saved a bank account for (their own profile), then the region in the device
 * language (e.g. "en-NG"), then the device time zone. Covers the fiat codes the app lists (FIAT_CURRENCIES).
 */
import type { BankAccount } from "@/store/useProfileStore";

const EURO_REGIONS = ["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"];

const REGION_FIAT: Record<string, string> = {
  NG: "NGN",
  GH: "GHS",
  KE: "KES",
  ZA: "ZAR",
  PH: "PHP",
  VN: "VND",
  BR: "BRL",
  IN: "INR",
  MY: "MYR",
  ID: "IDR",
  MX: "MXN",
  GB: "GBP",
  US: "USD",
  ...Object.fromEntries(EURO_REGIONS.map((r) => [r, "EUR"])),
};

const TIMEZONE_REGION: Record<string, string> = {
  "Africa/Lagos": "NG",
  "Africa/Accra": "GH",
  "Africa/Nairobi": "KE",
  "Africa/Johannesburg": "ZA",
  "Asia/Manila": "PH",
  "Asia/Ho_Chi_Minh": "VN",
  "Asia/Saigon": "VN",
  "America/Sao_Paulo": "BR",
  "Asia/Kolkata": "IN",
  "Asia/Calcutta": "IN",
  "Asia/Kuala_Lumpur": "MY",
  "Asia/Jakarta": "ID",
  "America/Mexico_City": "MX",
  "Europe/London": "GB",
};

function regionFromLocale(): string | null {
  if (typeof navigator === "undefined") return null;
  for (const tag of [...(navigator.languages ?? []), navigator.language]) {
    const region = tag?.split("-")[1]?.toUpperCase();
    if (region && REGION_FIAT[region]) return region;
  }
  return null;
}

function regionFromTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return TIMEZONE_REGION[tz] ?? null;
  } catch {
    return null;
  }
}

/** True when the person's own fiat (saved bank account currency, else device region) is `fiat`. */
export function prefersFiat(fiat: string, bankAccounts: Pick<BankAccount, "currency">[] = []): boolean {
  if (bankAccounts.some((b) => b.currency === fiat)) return true;
  const region = regionFromLocale() ?? regionFromTimeZone();
  return !!region && REGION_FIAT[region] === fiat;
}

/** The device's likely local fiat code (language region, then time zone), or null when it can't be told or isn't a listed currency. */
export function detectLocalFiat(): string | null {
  const region = regionFromLocale() ?? regionFromTimeZone();
  return region ? REGION_FIAT[region] ?? null : null;
}
