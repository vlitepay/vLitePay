"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/**
 * Merchant / user avatar circle (P2P cards, Accept sheet, Search, Send).
 * Initials show only while the image is genuinely unknown or failed.
 * URLs that have already loaded once in this tab (or completed from the
 * browser disk cache on mount) skip the initials flash.
 */

/** Session memory of URLs that painted successfully — survives React remounts. */
const loadedUrls = new Set<string>();
const failedUrls = new Set<string>();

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
  const imgRef = useRef<HTMLImageElement>(null);
  const knownLoaded = !!(url && loadedUrls.has(url));
  const knownFailed = !!(url && failedUrls.has(url));

  const [status, setStatus] = useState<{ url: string; state: "loaded" | "error" } | null>(() => {
    if (url && loadedUrls.has(url)) return { url, state: "loaded" };
    if (url && failedUrls.has(url)) return { url, state: "error" };
    return null;
  });

  // Keep state in sync when the URL prop changes.
  useEffect(() => {
    if (!url) {
      setStatus(null);
      return;
    }
    if (loadedUrls.has(url)) {
      setStatus({ url, state: "loaded" });
      return;
    }
    if (failedUrls.has(url)) {
      setStatus({ url, state: "error" });
      return;
    }
    // Already complete from HTTP cache before React hydrated the effect?
    const el = imgRef.current;
    if (el && el.complete) {
      if (el.naturalWidth > 0) {
        loadedUrls.add(url);
        setStatus({ url, state: "loaded" });
      } else {
        failedUrls.add(url);
        setStatus({ url, state: "error" });
      }
    }
  }, [url]);

  const state =
    url && status?.url === url
      ? status.state
      : knownLoaded
        ? "loaded"
        : knownFailed
          ? "error"
          : "loading";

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
          // Hint the browser this is important chrome, not below-the-fold content.
          fetchPriority="high"
          onLoad={() => {
            if (url) loadedUrls.add(url);
            setStatus({ url: url!, state: "loaded" });
          }}
          onError={() => {
            if (url) failedUrls.add(url);
            setStatus({ url: url!, state: "error" });
          }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
}
