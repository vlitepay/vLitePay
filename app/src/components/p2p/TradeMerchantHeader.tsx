"use client";

import { ShieldCheck } from "lucide-react";
import { MerchantAvatar } from "@/components/p2p/MerchantAvatar";
import { useMerchantAvatars } from "@/hooks/useMerchantAvatars";
import { useUsernameOf } from "@/hooks/useUsernameRegistry";
import { parseTerms } from "@/lib/paymentMethods";

/**
 * Merchant avatar + name + the offer's terms (the same text the Accept offer card shows), rendered as the
 * first item INSIDE TradeChat's scrollable message area — it scrolls away with the messages, it is not a
 * pinned header. Display only: reuses the avatar cache and username lookup the P2P offer card already uses.
 */
export function TradeMerchantHeader({ merchant, terms }: { merchant: `0x${string}`; terms?: string }) {
  const avatars = useMerchantAvatars([merchant]);
  const { data: username } = useUsernameOf(merchant);
  // Terms text plus the accepted payment-method labels; the machine-readable PAY: line itself is never shown raw.
  const { text: termsText, methods: payMethods } = parseTerms(terms);
  const displayName = (username as string | undefined) || `${merchant.slice(0, 6)}…${merchant.slice(-4)}`;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3">
        <MerchantAvatar
          url={avatars[merchant.toLowerCase()]}
          alt={displayName}
          initials={merchant.slice(2, 4).toUpperCase()}
          className="h-11 w-11"
        />
        <div className="flex items-center gap-1.5 font-medium text-sm min-w-0">
          <span className="truncate">{displayName}</span>
          <ShieldCheck size={14} className="text-success shrink-0" />
        </div>
      </div>
      {termsText && <p className="text-sm text-ink-muted rounded-2xl bg-white/40 dark:bg-white/5 p-3">{termsText}</p>}
      {payMethods.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {payMethods.map((m) => (
            <span
              key={m}
              className="rounded-full border border-white/30 dark:border-white/10 bg-white/50 dark:bg-white/5 px-3 py-1 text-xs font-medium"
            >
              {m}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
