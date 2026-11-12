"use client";

import { useEffect } from "react";
import { showErrorToast } from "@/store/useToastStore";

/**
 * Drop-in for the inline `{error && <p className="text-danger">{error}</p>}` that used to sit under/next to a button: it renders
 * nothing in place and shows the message in the app-wide top banner instead (see ErrorToaster). It fires when the message
 * appears or changes; clearing it (null/empty) does nothing, and dismissing the banner never touches the caller's own state.
 */
export function ErrorNotice({ message }: { message?: string | null }) {
  useEffect(() => {
    if (message) showErrorToast(message);
  }, [message]);
  return null;
}
