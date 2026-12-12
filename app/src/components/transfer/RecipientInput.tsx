"use client";

import { useEffect, useMemo, useState } from "react";
import { isAddress } from "viem";
import { useAccount } from "wagmi";
import { CheckCircle2, XCircle } from "lucide-react";
import clsx from "clsx";
import { useResolveUsername } from "@/hooks/useUsernameRegistry";
import { useMerchantAvatars } from "@/hooks/useMerchantAvatars";
import { MerchantAvatar } from "@/components/p2p/MerchantAvatar";
import { RecentSuggestions } from "@/components/shared/RecentSuggestions";
import { useRecentHistoryStore } from "@/store/useRecentHistoryStore";
import { QrScannerModal } from "./QrScannerModal";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function RecipientInput({
  value,
  onChange,
  onResolvedAddress,
}: {
  value: string;
  onChange: (v: string) => void;
  onResolvedAddress: (addr: `0x${string}` | null) => void;
}) {
  const [mode, setMode] = useState<"username" | "address">("username");
  const { address } = useAccount();
  const addRecentRecipient = useRecentHistoryStore((s) => s.addRecent);
  // Separate lists per mode — a saved address isn't a useful suggestion
  // while typing a username, and vice versa.
  const recentCategory = mode === "username" ? "send-recipient-username" : "send-recipient-address";
  const recentRecipients = useRecentHistoryStore((s) => s.getRecent(recentCategory, address));

  const looksLikeUsername = mode === "username" && value.length >= 3 && !value.startsWith("0x");
  const { data: resolved } = useResolveUsername(looksLikeUsername ? value : "");

  const resolvedAddress: `0x${string}` | null = useMemo(() => {
    if (mode === "address") {
      return isAddress(value) ? (value as `0x${string}`) : null;
    }
    if (resolved && resolved !== ZERO_ADDRESS) return resolved as `0x${string}`;
    return null;
  }, [mode, value, resolved]);

  const avatars = useMerchantAvatars([resolvedAddress ?? undefined]);
  const avatarUrl = resolvedAddress ? avatars[resolvedAddress.toLowerCase()] : undefined;
  const initials = (mode === "username" && value ? value.charAt(0) : resolvedAddress?.slice(2, 4) || "?").toUpperCase();

  useEffect(() => {
    onResolvedAddress(resolvedAddress);
  }, [resolvedAddress, onResolvedAddress]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs font-medium text-ink-muted">Send to</label>
        <div className="flex gap-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("username")}
            className={clsx(
              "px-2.5 py-1 rounded-full font-semibold transition-colors",
              mode === "username" ? "bg-vlite-navy-light text-white" : "text-ink-muted"
            )}
          >
            Username
          </button>
          <button
            type="button"
            onClick={() => setMode("address")}
            className={clsx(
              "px-2.5 py-1 rounded-full font-semibold transition-colors",
              mode === "address" ? "bg-vlite-navy-light text-white" : "text-ink-muted"
            )}
          >
            Address
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        {/* Avatar appears as soon as the recipient resolves — premium identity cue */}
        {resolvedAddress && (
          <MerchantAvatar
            url={avatarUrl}
            alt={mode === "username" ? `@${value}` : "Recipient"}
            initials={initials}
            className="h-11 w-11 text-sm shadow-sm"
          />
        )}
        <input
          value={value}
          onChange={(e) =>
            onChange(mode === "username" ? e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") : e.target.value)
          }
          onBlur={() => {
            // Only record recipients that actually resolved — avoids
            // polluting suggestions with typos or unresolved usernames.
            if (resolvedAddress) addRecentRecipient(recentCategory, address, value);
          }}
          placeholder={mode === "username" ? "username" : "0x…"}
          className="flex-1 min-w-0 stat-mono rounded-xl px-3.5 py-2.5 bg-white/50 dark:bg-white/5 border border-black/[0.06] dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan/60 transition-shadow"
        />
        <QrScannerModal
          onScan={(v) => {
            setMode("address");
            onChange(v);
          }}
        />
      </div>

      {!value && <RecentSuggestions values={recentRecipients} onSelect={onChange} />}

      {value.length >= 3 && (
        <div
          className={clsx(
            "flex items-center gap-2 rounded-xl px-3 py-2 text-xs",
            resolvedAddress
              ? "bg-success/10 text-success"
              : "bg-danger/10 text-danger"
          )}
        >
          {resolvedAddress ? <CheckCircle2 size={14} className="shrink-0" /> : <XCircle size={14} className="shrink-0" />}
          {resolvedAddress ? (
            <span className="min-w-0 truncate">
              {mode === "username" ? (
                <>
                  <span className="font-semibold">@{value}</span>
                  <span className="text-success/80"> · {resolvedAddress.slice(0, 6)}…{resolvedAddress.slice(-4)}</span>
                </>
              ) : (
                <span className="font-medium stat-mono">
                  {resolvedAddress.slice(0, 6)}…{resolvedAddress.slice(-4)}
                </span>
              )}
            </span>
          ) : (
            <span>{mode === "username" ? "Username not found" : "Invalid address"}</span>
          )}
        </div>
      )}
    </div>
  );
}
