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
const TONE_CLASS = {
  brand: "text-vlite-navy dark:text-vlite-offwhite",
  white: "text-white",
  cyan: "text-vlite-cyan",
  connect: "text-vlite-purple dark:text-vlite-cyan",
} as const;

export function BrandWordmark({
  className,
  size = "text-lg",
  tone = "brand",
}: {
  className?: string;
  size?: string;
  /** "brand" (default): navy (light theme) / off-white (dark theme) — used by Header and ConnectScreen, unaffected since neither passes this prop. "white": plain white. "cyan": vlite-cyan in both themes (marketing hero wordmark). "connect": vlite-purple on light theme, vlite-cyan on dark (ConnectScreen). */
  tone?: "brand" | "white" | "cyan" | "connect";
}) {
  return (
    <span className={cn("font-display font-extrabold tracking-tight inline-flex", size, className)}>
      <span className={TONE_CLASS[tone]}>vʟitePay</span>
    </span>
  );
}
