"use client";

import { useState } from "react";
import Image from "next/image";
import clsx from "clsx";
import type { Network } from "@/lib/networks";

/** A network's logo in a round chip. Falls back to the first letter if the image is missing or fails to load. */
export function NetworkLogo({ network, size = 36, className }: { network: Pick<Network, "label" | "logo">; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  const inner = Math.round(size * 0.58);
  return (
    <span
      className={clsx("flex shrink-0 items-center justify-center rounded-full bg-white/90 dark:bg-white/10 ring-1 ring-black/5 dark:ring-white/10", className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {network.logo && !failed ? (
        <Image src={network.logo} alt="" width={inner} height={inner} className="object-contain" unoptimized onError={() => setFailed(true)} />
      ) : (
        <span className="text-xs font-bold text-ink-muted">{network.label.charAt(0)}</span>
      )}
    </span>
  );
}
