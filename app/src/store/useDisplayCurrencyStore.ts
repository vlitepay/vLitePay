import { create } from "zustand";
import { persist } from "zustand/middleware";

interface DisplayCurrencyState {
  /** Preferred fiat for DISPLAYING balances and amounts (ISO code). Display only: on-chain assets stay USDC / EURC / cirBTC. */
  currency: string;
  /** True once the person picked a currency themselves, so automatic detection never overrides their choice. */
  userChosen: boolean;
  /** True once the one-time local currency detection has run on this device. */
  autoDetected: boolean;
  /** The person's own choice from the currency picker. */
  setCurrency: (currency: string) => void;
  /** One-time default from the device region. Ignored if the person already chose or detection already ran. */
  applyDetected: (currency: string | null) => void;
}

/** Device-local preference (localStorage). Starts as the device's local currency when it can be told, otherwise USD. */
export const useDisplayCurrencyStore = create<DisplayCurrencyState>()(
  persist(
    (set, get) => ({
      currency: "USD",
      userChosen: false,
      autoDetected: false,
      setCurrency: (currency) => set({ currency, userChosen: true }),
      applyDetected: (currency) => {
        const s = get();
        if (s.autoDetected) return;
        if (s.userChosen || !currency) {
          set({ autoDetected: true });
          return;
        }
        set({ currency, autoDetected: true });
      },
    }),
    { name: "vlitepay-display-currency" }
  )
);
