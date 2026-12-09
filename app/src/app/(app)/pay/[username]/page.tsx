"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useAccount } from "wagmi";
import { motion } from "framer-motion";
import { ArrowLeft, UserX } from "lucide-react";
import { SendPanel } from "@/components/transfer/SendPanel";
import { useResolveUsername } from "@/hooks/useUsernameRegistry";
import { useSendPrefillStore } from "@/store/useSendPrefillStore";
import { isValidUsername, parsePayParams } from "@/lib/payLink";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function PayView() {
  const params = useParams<{ username: string }>();
  const search = useSearchParams();
  const { address } = useAccount();

  const username = useMemo(() => {
    try {
      return decodeURIComponent(params.username ?? "").toLowerCase();
    } catch {
      return "";
    }
  }, [params.username]);
  const valid = isValidUsername(username);
  const { amount, token, note } = useMemo(() => parsePayParams(new URLSearchParams(search.toString())), [search]);

  const { data: resolved, isLoading } = useResolveUsername(valid ? username : "");
  const resolvedAddress = resolved && resolved !== ZERO_ADDRESS ? (resolved as `0x${string}`) : null;
  const isSelf = !!resolvedAddress && !!address && resolvedAddress.toLowerCase() === address.toLowerCase();

  // Hand the link's recipient / amount / token to the Send panel, and only mount the panel afterwards so it reads them on its first render.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!valid || !resolvedAddress || isSelf) return;
    useSendPrefillStore.getState().setPrefill({ recipient: username, amount, token });
    setReady(true);
  }, [valid, resolvedAddress, isSelf, username, amount, token]);

  const header = (
    <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink-light dark:hover:text-ink-dark min-h-[44px]">
      <ArrowLeft size={16} aria-hidden /> Home
    </Link>
  );

  if (!valid || (!isLoading && !resolvedAddress)) {
    return (
      <div className="space-y-4">
        {header}
        <div className="glass-panel p-8 text-center space-y-2">
          <UserX className="mx-auto text-ink-muted" size={32} aria-hidden />
          <h1 className="font-semibold text-lg">Pay link not found</h1>
          <p className="text-sm text-ink-muted text-pretty">
            {valid ? `We couldn't find @${username}. Check the link with the person who sent it.` : "That doesn't look like a valid username."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {header}

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel rounded-[2rem] relative overflow-hidden p-6 text-center"
      >
        <div className="portfolio-wash absolute inset-0" aria-hidden />
        <div className="relative flex flex-col items-center gap-2">
          <span
            className="h-16 w-16 rounded-full bg-vlite-gradient text-white text-2xl font-bold flex items-center justify-center shadow-glow"
            aria-hidden
          >
            {username.charAt(0).toUpperCase()}
          </span>
          <p className="text-sm text-ink-muted">{amount ? "Payment request from" : "Pay"}</p>
          <h1 className="text-2xl font-bold tracking-tight">@{username}</h1>
          {amount && (
            <p className="stat-mono text-3xl font-bold tracking-[-0.03em]">
              {amount} {token ?? "USDC"}
            </p>
          )}
          {note && <p className="text-sm text-ink-muted max-w-xs text-pretty">&ldquo;{note}&rdquo;</p>}
        </div>
      </motion.div>

      {isSelf ? (
        <p className="glass-panel px-4 py-3 text-sm text-ink-muted text-center">This is your own pay link. Share it so others can pay you.</p>
      ) : ready ? (
        <SendPanel />
      ) : (
        <div className="glass-panel h-40 animate-pulse bg-white/40 dark:bg-white/5" />
      )}
    </div>
  );
}

export default function PayPage() {
  return (
    <Suspense fallback={<div className="glass-panel h-40 animate-pulse bg-white/40 dark:bg-white/5" />}>
      <PayView />
    </Suspense>
  );
}
