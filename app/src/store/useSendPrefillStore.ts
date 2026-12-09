"use client";

import { create } from "zustand";
import type { TokenSymbol } from "@/lib/constants";

/**
 * One-shot hand-off to the Send panel: a recipient from Home's "Send again" contacts, or a full recipient + amount + token from a
 * pay link. Not persisted: the Send panel reads it on mount and clears it, so reopening Send later starts empty.
 */
interface SendPrefillState {
  recipient: string | null;
  amount: string | null;
  token: TokenSymbol | null;
  setRecipient: (username: string | null) => void;
  setPrefill: (p: { recipient: string | null; amount?: string | null; token?: TokenSymbol | null }) => void;
  clear: () => void;
}

export const useSendPrefillStore = create<SendPrefillState>((set) => ({
  recipient: null,
  amount: null,
  token: null,
  setRecipient: (recipient) => set({ recipient, amount: null, token: null }),
  setPrefill: ({ recipient, amount = null, token = null }) => set({ recipient, amount, token }),
  clear: () => set({ recipient: null, amount: null, token: null }),
}));
