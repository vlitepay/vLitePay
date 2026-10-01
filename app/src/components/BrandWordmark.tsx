import { cn } from "@/lib/utils";

/**
 * The "vʟitePay" wordmark — the character after "v" is U+029F LATIN LETTER
 * SMALL CAPITAL L (ʟ), not a regular "L". Used only on the header and the
 * connect/login screen per this pass's scope.
 *
 * Deliberately separate from VLiteWordmark.tsx (plain "vLitePay"), which
 * stays untouched and keeps rendering everywhere else it's used
 * (tagline/body copy, buttons, KYC line, nav, and every other screen that
 * imports it) — those are explicitly unchanged this pass.
 */
export function BrandWordmark({
  className,
  size = "text-lg",
  tone = "brand",
}: {
  className?: string;
  size?: string;
  /** "brand" (default): navy (light theme) / off-white (dark theme) — used by Header and ConnectScreen, unaffected since neither passes this prop. "white": plain white, for sitting on a photo (marketing hero) rather than the app's own light/dark background. */
  tone?: "brand" | "white";
}) {
  return (
    <span className={cn("font-display font-extrabold tracking-tight inline-flex", size, className)}>
      <span className={tone === "white" ? "text-white" : "text-vlite-navy dark:text-vlite-offwhite"}>vʟitePay</span>
    </span>
  );
}
