"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/**
 * Merchant avatar circle for the P2P offer card and the Accept offer sheet. Same markup/classes both
 * places used before (gradient circle with initials); the only difference is how the image is handled:
 * the <img> is mounted the moment a URL is known (eager, no lazy-load) and sits over the initials, which
 * stay visible only while it loads or if it fails (broken/removed URL).
 */
export function MerchantAvatar({
  url,
  alt,
  initials,
  className,
}: {
  url?: string | null;
  alt: string;
  initials: string;
  /** Size classes for the circle, e.g. "h-11 w-11". */
  className: string;
}) {
  const [status, setStatus] = useState<{ url: string; state: "loaded" | "error" } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  // Already in the browser cache (or finished before hydration)? onLoad may never fire — check directly.
  useEffect(() => {
    const el = imgRef.current;
    if (!url || !el || !el.complete) return;
    setStatus({ url, state: el.naturalWidth > 0 ? "loaded" : "error" });
  }, [url]);

  const state = url && status?.url === url ? status.state : "loading";

  return (
    <div
      className={clsx(
        "relative rounded-full overflow-hidden shrink-0 bg-vlite-gradient flex items-center justify-center text-white font-semibold",
        className
      )}
    >
      {state !== "loaded" && initials}
      {url && state !== "error" && (
        <img
          ref={imgRef}
          src={url}
          alt={alt}
          loading="eager"
          decoding="async"
          onLoad={() => setStatus({ url, state: "loaded" })}
          onError={() => setStatus({ url, state: "error" })}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
}
