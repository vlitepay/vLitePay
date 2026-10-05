import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Saved bank rows for Bank cash-out v1, per wallet. Kept separate from
 * useProfileStore's P2P bank details (those can be shared in trade chats;
 * these are name-enquiry-verified payout targets).
 *
 * A row is only ever added by BankPanel after POST /bank/enquire returned
 * enquiryOk — accountName always comes from that response, never typed.
 */
export interface BankRow {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

interface BankStore {
  rows: Record<string, BankRow[]>;
  addRow: (address: string, row: BankRow) => void;
  removeRow: (address: string, bankCode: string, accountNumber: string) => void;
}

export const useBankStore = create<BankStore>()(
  persist(
    (set) => ({
      rows: {},
      addRow: (address, row) =>
        set((s) => {
          const key = address.toLowerCase();
          const existing = s.rows[key] ?? [];
          const rest = existing.filter((r) => !(r.bankCode === row.bankCode && r.accountNumber === row.accountNumber));
          return { rows: { ...s.rows, [key]: [...rest, row] } };
        }),
      removeRow: (address, bankCode, accountNumber) =>
        set((s) => {
          const key = address.toLowerCase();
          const existing = s.rows[key] ?? [];
          return {
            rows: { ...s.rows, [key]: existing.filter((r) => !(r.bankCode === bankCode && r.accountNumber === accountNumber)) },
          };
        }),
    }),
    { name: "vlitepay-bank-store" }
  )
);
