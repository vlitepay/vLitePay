"use client";

import { create } from "zustand";

/**
 * One-shot recipient hand-off from Home ("Send again" contacts) to the Send panel. Not persisted: the Send panel reads the value on
 * mount and clears it, so reopening Send later starts empty.
 */
interface SendPrefillState {
  recipient: string | null;
  setRecipient: (username: string | null) => void;
}

export const useSendPrefillStore = create<SendPrefillState>((set) => ({
  recipient: null,
  setRecipient: (recipient) => set({ recipient }),
}));
