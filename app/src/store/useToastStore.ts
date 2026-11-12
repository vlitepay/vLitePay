import { create } from "zustand";

export interface ErrorToast {
  id: number;
  message: string;
}

interface ToastState {
  toast: ErrorToast | null;
  show: (message: string) => void;
  dismiss: () => void;
}

let nextId = 1;

/** In-memory only (never persisted): one top banner at a time; a new error replaces the one on screen. */
export const useToastStore = create<ToastState>((set) => ({
  toast: null,
  show: (message) => set({ toast: { id: nextId++, message } }),
  dismiss: () => set({ toast: null }),
}));

/** Callable from anywhere (handlers, hooks, effects) without subscribing to the store. */
export function showErrorToast(message: string) {
  useToastStore.getState().show(message);
}
