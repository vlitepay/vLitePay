import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * A device-local record of each Arc bank cash-out: what was requested, the on-chain tx that funded it, and Nomba's full
 * response exactly as the backend returned it. (The backend also logs the same response server-side.)
 */
export interface BankPayoutRecord {
  reference: string; // merchantTxRef sent to Nomba
  txHash: string;
  wallet: string;
  ngnAmount: number;
  usdcPaid: number;
  bank: { name: string; code: string; accountNumber: string; accountName: string };
  /** "success" | "pending" as classified by the backend from Nomba's status. */
  status: "success" | "pending";
  nomba: unknown;
  createdAt: number;
}

interface BankPayoutStore {
  records: BankPayoutRecord[];
  add: (record: BankPayoutRecord) => void;
}

export const useBankPayoutStore = create<BankPayoutStore>()(
  persist(
    (set) => ({
      records: [],
      add: (record) => set((s) => ({ records: [record, ...s.records.filter((r) => r.reference !== record.reference)].slice(0, 100) })),
    }),
    { name: "vlitepay-bank-payouts" }
  )
);
