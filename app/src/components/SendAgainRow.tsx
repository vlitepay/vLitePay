"use client";

import { useMemo } from "react";
import { useAccount } from "wagmi";
import { motion } from "framer-motion";
import { MerchantAvatar } from "@/components/p2p/MerchantAvatar";
import { useMerchantAvatars } from "@/hooks/useMerchantAvatars";
import { useResolveUsername } from "@/hooks/useUsernameRegistry";
import { useNotificationStore } from "@/store/useNotificationStore";
import { useRecentHistoryStore } from "@/store/useRecentHistoryStore";

const EMPTY: string[] = [];
const MAX_CONTACTS = 8;
const USERNAME_RE = /^[a-z0-9_]{3,32}$/;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** One person you have paid: only shown when their username is registered on-chain. */
function ContactChip({ name, index, onSelect }: { name: string; index: number; onSelect: (username: string) => void }) {
  const { data: resolved, isLoading, isFetching } = useResolveUsername(name);
  const address =
    typeof resolved === "string" && resolved.toLowerCase() !== ZERO_ADDRESS ? resolved.toLowerCase() : undefined;
  const avatars = useMerchantAvatars([address]);
  const url = address ? avatars[address] : undefined;

  // Still resolving — avoid a flash of unregistered names from move receipts / typos.
  if (isLoading || isFetching) return null;
  // Not a registered username (e.g. "arc" from a Move networks receipt "To: Arc").
  if (!address) return null;

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(name)}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: index * 0.04, duration: 0.3 }}
      whileTap={{ scale: 0.94 }}
      className="snap-start shrink-0 w-[68px] flex flex-col items-center gap-1.5 min-h-[44px]"
      aria-label={`Send to ${name}`}
    >
      <span className="rounded-full p-[2px] bg-vlite-gradient shadow-card dark:shadow-card-dark">
        <span className="block rounded-full p-[2px] bg-surface-light dark:bg-surface-dark">
          <MerchantAvatar url={url} alt={`${name}'s profile picture`} initials={name.charAt(0).toUpperCase()} className="h-[52px] w-[52px] text-lg" />
        </span>
      </span>
      <span className="text-[11px] font-medium max-w-full truncate">@{name}</span>
    </motion.button>
  );
}

/**
 * "Send again": people this wallet has already paid, newest first, each with their profile picture when they have one.
 * Tapping one opens Send with that person filled in. Renders nothing until there is at least one contact.
 *
 * Contacts come from two places: the recent-recipient list this device keeps (recorded when a send is confirmed), and the
 * usernames on the receipts of earlier sends, so people who paid before this list existed still get a row.
 *
 * Only names that resolve to a registered UsernameRegistry address are shown — chain labels from Move networks
 * (e.g. receipt To: "Arc") and unregistered strings never appear.
 */
export function SendAgainRow({ onSelect }: { onSelect: (username: string) => void }) {
  const { address } = useAccount();
  const key = `send-recipient-username:${(address ?? "local").toLowerCase()}`;
  const recents = useRecentHistoryStore((s) => s.entries[key]) ?? EMPTY;
  const notifications = useNotificationStore((s) => s.notifications);

  const contacts = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (raw: string) => {
      const name = raw.trim().toLowerCase().replace(/^@/, "");
      // Skip addresses and anything that is not a username shape (chain labels with spaces, etc.).
      if (!USERNAME_RE.test(name) || seen.has(name)) return;
      seen.add(name);
      out.push(name);
    };
    recents.forEach(add);
    // Earlier confirmed sends, newest first (the store keeps newest first). The "To" row holds a username, or a short address / chain label we skip via USERNAME_RE + registry check in ContactChip.
    for (const n of notifications) {
      if (n.category !== "send" || n.receipt?.status !== "success") continue;
      const to = n.receipt.rows?.find((r) => r.label === "To")?.value;
      if (to) add(to);
    }
    return out.slice(0, MAX_CONTACTS);
  }, [recents, notifications]);

  if (contacts.length === 0) return null;

  return (
    <section aria-label="Send again">
      <h2 className="text-sm font-semibold text-ink-muted mb-2 px-1">Send again</h2>
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {contacts.map((name, i) => (
          <ContactChip key={name} name={name} index={i} onSelect={onSelect} />
        ))}
      </div>
    </section>
  );
}
