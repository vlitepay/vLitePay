"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { HomeActionSheet } from "@/components/HomeActionSheet";

/**
 * Presents the accept-offer screen (app/(app)/p2p/offer/[id]/page.tsx) as a bottom sheet — the same sheet as Home's Add funds /
 * Buy with card: slides up, dims the page, scrolls its body, closes on the backdrop, the X or Escape. Closing leaves the screen
 * exactly as the old "Back to offers" link did (router.back(), or the offers list when there is no history), after the slide-out.
 * Presentation only: the page's data loading and accept/approve logic are untouched.
 */
export function OfferAcceptSheet({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function close() {
    if (!open) return;
    setOpen(false);
    // Let the slide-out finish, then leave — same destination as the old "Back to offers".
    timer.current = setTimeout(() => {
      if (typeof window !== "undefined" && window.history.length > 1) router.back();
      else router.push("/p2p");
    }, 250);
  }

  return (
    <HomeActionSheet open={open} title="Accept offer" onClose={close}>
      {children}
    </HomeActionSheet>
  );
}
