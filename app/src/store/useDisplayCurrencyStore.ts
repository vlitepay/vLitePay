import { create } from "zustand";
import { persist } from "zustand/middleware";

interface DisplayCurrencyState {
  /** Preferred fiat for DISPLAYING the Home portfolio total (ISO code). Display only: on-chain assets stay USDC / EURC / cirBTC. */
  currency: string;
  setCurrency: (currency: string) => void;
}

/** Device-local preference (localStorage), USD until the person picks another. */
export const useDisplayCurrencyStore = create<DisplayCurrencyState>()(
  persist(
    (set) => ({
      currency: "USD",
      setCurrency: (currency) => set({ currency }),
    }),
    { name: "vlitepay-display-currency" }
  )
);
