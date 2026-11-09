import Image from "next/image";
import clsx from "clsx";

/**
 * The one vLitePay mark everywhere: the circular premium brand mark (white
 * disc, V + gold star) at public/brand/vlitepay-mark.png. Circle only — no
 * rounded-square frame. Header, splash, post-login loading, Deposit QR,
 * Profile and the rating modal all render this.
 */
export function BrandMark({
  size = 34,
  withHalo = false,
  className,
}: {
  size?: number;
  withHalo?: boolean;
  className?: string;
}) {
  return (
    <div className={clsx("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      {withHalo && <span className="vlite-halo rounded-full" aria-hidden />}
      <Image
        src="/brand/vlitepay-mark.png"
        alt="vʟitePay"
        width={size}
        height={size}
        className="relative rounded-full"
        priority
        decoding="sync"
        unoptimized
      />
    </div>
  );
}
