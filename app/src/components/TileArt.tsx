"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import clsx from "clsx";

/**
 * A tile/card icon: the supplied artwork (e.g. /icons/transfer/send.webp) in a fixed square box, object-contain, transparent
 * background. If there is no image, or it fails to load, the tile's existing (lucide) icon is rendered instead — so one missing file
 * only affects that tile.
 */
export function TileArt({
  image,
  fallback,
  size = 48,
  boxClassName,
}: {
  image?: string;
  fallback: ReactNode;
  size?: number;
  /** Size of the box the art is centred in. Defaults to the art size. */
  boxClassName?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!image || failed) return <>{fallback}</>;
  return (
    <div className={clsx("flex items-center justify-center", boxClassName)} style={boxClassName ? undefined : { width: size, height: size }}>
      <Image
        src={image}
        alt=""
        width={size}
        height={size}
        className="object-contain"
        style={{ width: size, height: size }}
        loading="eager"
        decoding="sync"
        unoptimized
        onError={() => setFailed(true)}
      />
    </div>
  );
}
