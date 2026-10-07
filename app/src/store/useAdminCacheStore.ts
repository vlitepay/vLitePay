"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Trade, MerchantApplication } from "@/lib/types/p2p";
import { bigintSafeStorage, syncStoreAcrossTabs } from "./cacheStorage";

interface AdminCacheState {
  disputedTrades: Trade[];
  resolvedTrades: Trade[];
  merchantApplications: MerchantApplication[];
  /**
   * Lowercased addresses this device has ever seen as an approved merchant.
   * P2PEscrow has no on-chain "restricted" flag the app reads (restrictMerchant
   * just clears isApprovedMerchant), so "restricted" on the Merchant
   * Management page = seen approved here before, now neither approved nor
   * pending.
   */
  everApprovedMerchants: string[];
  updatedAt: number;
  /** Only ever called with a fully successful read — see useDisputedTrades.ts / useMerchantApplications.ts's safe-fetch pattern. */
  setDisputedTrades: (trades: Trade[], resolvedTrades: Trade[]) => void;
  setMerchantApplications: (applications: MerchantApplication[]) => void;
  rememberApprovedMerchants: (addresses: string[]) => void;
}

const STORAGE_KEY = "vlitepay-admin-cache";

export const useAdminCacheStore = create<AdminCacheState>()(
  persist(
    (set) => ({
      disputedTrades: [],
      resolvedTrades: [],
      merchantApplications: [],
      everApprovedMerchants: [],
      updatedAt: 0,
      setDisputedTrades: (disputedTrades, resolvedTrades) =>
        set({ disputedTrades, resolvedTrades, updatedAt: Date.now() }),
      setMerchantApplications: (merchantApplications) =>
        set({ merchantApplications, updatedAt: Date.now() }),
      rememberApprovedMerchants: (addresses) =>
        set((s) => {
          const known = new Set(s.everApprovedMerchants);
          const added = addresses.map((a) => a.toLowerCase()).filter((a) => !known.has(a));
          return added.length > 0 ? { everApprovedMerchants: [...s.everApprovedMerchants, ...added] } : s;
        }),
    }),
    { name: STORAGE_KEY, storage: bigintSafeStorage }
  )
);

syncStoreAcrossTabs(STORAGE_KEY, useAdminCacheStore as any);
