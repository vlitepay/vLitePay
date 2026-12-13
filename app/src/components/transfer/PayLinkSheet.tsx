"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccount } from "wagmi";
import { ClipboardPaste, Link2, UserX } from "lucide-react";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { MerchantAvatar } from "@/components/p2p/MerchantAvatar";
import { useMerchantAvatars } from "@/hooks/useMerchantAvatars";
import { useResolveUsername } from "@/hooks/useUsernameRegistry";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { parsePayInput } from "@/lib/payLink";
import { TransferSheet } from "@/components/transfer/TransferSheet";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/**
 * In-app entry for pay/request links only (not bare usernames — that is Send).
 * Paste a shared link → preview avatar, amount, note → Continue opens Send prefilled.
 */
export function PayLinkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { address } = useAccount();
  const [raw, setRaw] = useState("");
  const [sendOpen, setSendOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      setRaw("");
      setSendOpen(false);
    }
  }, [open]);

  const trimmed = raw.trim();
  const parsed = useMemo(() => parsePayInput(raw), [raw]);
  const username = parsed?.username ?? "";
  // Typed something that is not a link shape (e.g. bare @name) — guide them to Send.
  const notALink = trimmed.length > 0 && !parsed;

  const { data: resolved, isLoading, isFetching } = useResolveUsername(username);
  const resolvedAddress = resolved && resolved !== ZERO_ADDRESS ? (resolved as `0x${string}`) : null;
  const looking = !!username && (isLoading || isFetching);
  const notFound = !!username && !looking && !resolvedAddress;
  const isSelf = !!resolvedAddress && !!address && resolvedAddress.toLowerCase() === address.toLowerCase();

  const avatars = useMerchantAvatars([resolvedAddress ?? undefined]);
  const avatarUrl = resolvedAddress ? avatars[resolvedAddress.toLowerCase()] : undefined;
  const initials = username ? username.slice(0, 2).toUpperCase() : "?";

  async function pasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text?.trim()) setRaw(text.trim());
    } catch {
      // Permissions / non-secure context — user can still long-press paste.
    }
  }

  function continueToSend() {
    if (!parsed || !resolvedAddress || isSelf) return;
    useSendPrefillStore.getState().setPrefill({
      recipient: parsed.username,
      amount: parsed.amount,
      token: parsed.token,
    });
    setSendOpen(true);
  }

  return (
    <>
      <HomeActionSheet
        open={open && !sendOpen}
        title="Pay"
        onClose={onClose}
        sheetClassName="flex flex-col max-h-[72dvh]"
        bodyClassName="transfer-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain space-y-4"
      >
        <div className="space-y-1.5">
          <label htmlFor="pay-link-input" className="text-xs text-ink-muted px-0.5">
            Pay or request link
          </label>
          <div className="relative">
            <input
              id="pay-link-input"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="Paste a pay or request link"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="w-full rounded-2xl glass-panel-flush pl-4 pr-12 py-3.5 text-sm outline-none focus:ring-1 focus:ring-vlite-cyan/40"
            />
            <button
              type="button"
              onClick={pasteFromClipboard}
              aria-label="Paste from clipboard"
              className="absolute right-2 top-1/2 -translate-y-1/2 h-9 w-9 rounded-xl flex items-center justify-center text-ink-muted hover:text-vlite-cyan transition-colors"
            >
              <ClipboardPaste size={16} />
            </button>
          </div>
        </div>

        {!trimmed && (
          <div className="glass-panel-flush rounded-2xl p-5 text-center space-y-2">
            <Link2 className="mx-auto text-ink-muted" size={22} aria-hidden />
            <p className="text-sm text-ink-muted text-pretty">
              Paste a pay or request link someone shared. To pay a username only, use Send.
            </p>
          </div>
        )}

        {notALink && (
          <div className="glass-panel-flush rounded-2xl p-4 text-center">
            <p className="text-sm text-ink-muted text-pretty">
              That doesn't look like a pay link. Paste a full link, or use <span className="font-semibold text-ink-light dark:text-ink-dark">Send</span> for a
              username.
            </p>
          </div>
        )}

        {username && looking && (
          <div className="glass-panel h-28 animate-pulse rounded-[1.5rem] bg-white/40 dark:bg-white/5" />
        )}

        {notFound && (
          <div className="glass-panel rounded-[1.5rem] p-6 text-center space-y-2">
            <UserX className="mx-auto text-ink-muted" size={28} aria-hidden />
            <h2 className="font-semibold text-base">Pay link not found</h2>
            <p className="text-sm text-ink-muted text-pretty">
              We couldn't find @{username}. Check the link with the person who sent it.
            </p>
          </div>
        )}

        {resolvedAddress && (
          <div className="relative overflow-hidden rounded-[1.5rem] glass-panel p-5 text-center space-y-3">
            <div className="portfolio-wash absolute inset-0" aria-hidden />
            <div className="relative flex flex-col items-center gap-2">
              <MerchantAvatar
                url={avatarUrl}
                alt={username}
                initials={initials}
                className="h-16 w-16 text-lg"
              />
              <p className="text-sm text-ink-muted">{parsed?.amount ? "Payment request from" : "Pay"}</p>
              <p className="text-xl font-bold tracking-tight">@{username}</p>
              {parsed?.amount && (
                <p className="stat-mono text-3xl font-bold tracking-[-0.03em]">
                  {parsed.amount} {parsed.token ?? "USDC"}
                </p>
              )}
              {parsed?.note && (
                <p className="text-sm text-ink-muted max-w-xs text-pretty">&ldquo;{parsed.note}&rdquo;</p>
              )}
            </div>
          </div>
        )}

        {isSelf && (
          <p className="text-sm text-ink-muted text-center px-2">This is your own pay link. Share it so others can pay you.</p>
        )}

        {resolvedAddress && !isSelf && (
          <button type="button" onClick={continueToSend} className="btn-vlite-primary w-full min-h-[52px]">
            Continue to pay
          </button>
        )}
      </HomeActionSheet>

      <TransferSheet
        kind={sendOpen ? "send" : null}
        onClose={() => {
          setSendOpen(false);
          onClose();
        }}
      />
    </>
  );
}
