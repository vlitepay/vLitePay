import clsx from "clsx";
import { chipClassFor } from "@/lib/paymentMethods";

/** One accepted-payment-method label as a coloured glass chip (colours come from the single list in lib/paymentMethods.ts). */
export function PaymentChip({ label, size = "sm" }: { label: string; size?: "sm" | "md" }) {
  return (
    <span
      className={clsx(
        "rounded-full border font-medium",
        size === "md" ? "px-3 py-1 text-xs" : "px-2.5 py-0.5 text-[11px]",
        chipClassFor(label)
      )}
    >
      {label}
    </span>
  );
}
