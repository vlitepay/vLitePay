"use client";

import { useAccount } from "wagmi";
import { motion } from "framer-motion";
import { useRecentHistoryStore } from "@/store/useRecentHistoryStore";

const EMPTY: string[] = [];
const MAX_CONTACTS = 8;

/** Stable, brand-coloured avatar fill derived from the username so the same person always looks the same. */
const AVATAR_FILLS = [
  "from-cyan-400 to-indigo-500",
  "from-indigo-400 to-purple-600",
  "from-violet-400 to-fuchsia-500",
  "from-sky-400 to-blue-600",
  "from-teal-400 to-cyan-600",
];
function fillFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_FILLS[h % AVATAR_FILLS.length];
}

/**
 * "Send again": usernames this wallet has already sent to (the same recent-recipient list the Send panel keeps on this device).
 * Tapping one opens Send with that person filled in. Renders nothing until there is at least one contact.
 */
export function SendAgainRow({ onSelect }: { onSelect: (username: string) => void }) {
  const { address } = useAccount();
  const key = `send-recipient-username:${(address ?? "local").toLowerCase()}`;
  const contacts = useRecentHistoryStore((s) => s.entries[key]) ?? EMPTY;

  if (contacts.length === 0) return null;

  return (
    <section aria-label="Send again">
      <h2 className="text-sm font-semibold text-ink-muted mb-2 px-1">Send again</h2>
      <div className="flex gap-3 overflow-x-auto -mx-4 px-4 pb-1 snap-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {contacts.slice(0, MAX_CONTACTS).map((name, i) => (
          <motion.button
            key={name}
            type="button"
            onClick={() => onSelect(name)}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.04, duration: 0.3 }}
            whileTap={{ scale: 0.94 }}
            className="snap-start shrink-0 w-[64px] flex flex-col items-center gap-1.5 min-h-[44px]"
            aria-label={`Send to ${name}`}
          >
            <span
              className={`h-14 w-14 rounded-full bg-gradient-to-br ${fillFor(name)} text-white text-lg font-bold flex items-center justify-center shadow-card dark:shadow-card-dark`}
              aria-hidden
            >
              {name.charAt(0).toUpperCase()}
            </span>
            <span className="text-[11px] font-medium max-w-full truncate">@{name}</span>
          </motion.button>
        ))}
      </div>
    </section>
  );
}
