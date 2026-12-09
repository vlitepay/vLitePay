"use client";

import { useEffect } from "react";

/** Registers the offline-fallback service worker. Production only, so it never interferes with local development. */
export function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Installing the worker is optional; the app works the same without it.
    });
  }, []);
  return null;
}
