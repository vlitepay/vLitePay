"use client";

import { ErrorNotice } from "@/components/shared/ErrorNotice";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { Loader2 } from "lucide-react";
import { createOnrampKit, fetchOnrampSession } from "@circle-fin/onramp-kit";
import { HomeActionSheet } from "@/components/HomeActionSheet";
import { ReceiptCard } from "@/components/ReceiptCard";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { getCircleSession } from "@/lib/circleSession";
import { notify } from "@/lib/notify";

type Phase = "open" | "success" | "error";

/**
 * Circle Onramp Kit (sandbox/test) — the ONE shared "Buy with card" flow, used by Transfer → Deposit and Home → Add funds.
 * The server mints the session (/api/onramp/sessions, API key stays server-side); the hosted widget mounts inside the
 * bottom sheet only, and funds are delivered to the user's Arc address. No wallet adapter is involved.
 */
function OnrampFlow({ address, onClose }: { address: `0x${string}`; onClose: () => void }) {
  const { connector } = useAccount();
  const { refetch: refetchBalances } = useTokenBalances();
  const [phase, setPhase] = useState<Phase>("open");
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const savedRef = useRef(false);
  const isCircle = connector?.id === "circle-email";

  useEffect(() => {
    if (phase !== "open") return;
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let widget: unknown = null;
    setReady(false);

    (async () => {
      try {
        // Circle email/Google sessions send their userToken so the server can confirm the address is theirs.
        const userToken = isCircle ? getCircleSession()?.userToken : undefined;
        if (isCircle && !userToken) throw new Error("Your session isn't available. Please sign in again.");

        const session = await fetchOnrampSession({
          url: "/api/onramp/sessions",
          body: { destinationAddress: address, ...(userToken ? { userToken } : {}) },
        });
        if (cancelled) return;

        const onramp = createOnrampKit();
        widget = onramp.mountIframe({
          session,
          container,
          onInitializationSuccess: () => {
            if (!cancelled) setReady(true);
          },
          onDepositSettled: (envelope) => {
            if (cancelled) return;
            const payload = (envelope as unknown as { payload?: Record<string, unknown> } | undefined)?.payload;
            const order = typeof payload?.orderId === "string" ? payload.orderId : null;
            setOrderId(order);
            setPhase("success");
            // One store entry per completed purchase (same store Send/Swap write to → Home Recent + Profile History). Amount and
            // token are included only if the kit's payload exposes them under a recognisable name; otherwise a plain "Completed" row.
            if (!savedRef.current) {
              savedRef.current = true;
              const rawAmount = payload?.amount ?? payload?.cryptoAmount;
              const rawToken = payload?.asset ?? payload?.token ?? payload?.currency;
              const amountText =
                (typeof rawAmount === "string" || typeof rawAmount === "number") && typeof rawToken === "string"
                  ? `${rawAmount} ${rawToken}`
                  : null;
              notify({
                category: "send",
                title: "Deposit complete",
                message: amountText ? `${amountText} added via Buy with card (sandbox).` : "Deposit completed via Buy with card (sandbox).",
                href: "/transfer?tab=deposit",
                receipt: {
                  status: "success",
                  title: "Deposit received",
                  subtitle: "Your purchase settled on Arc Testnet (sandbox).",
                  rows: [
                    ...(amountText ? [{ label: "Amount", value: amountText }] : []),
                    { label: "Network", value: "Arc Testnet" },
                    { label: "Destination", value: `${address.slice(0, 6)}…${address.slice(-4)}`, mono: true },
                    ...(order ? [{ label: "Order", value: order, mono: true }] : []),
                    { label: "Status", value: "Completed" },
                  ],
                },
              });
            }
            refetchBalances();
          },
          onSessionExpired: () => {
            if (cancelled) return;
            setErrorMsg("This session expired. Try again to continue.");
            setPhase("error");
          },
        });
      } catch (err) {
        if (cancelled) return;
        setErrorMsg(err instanceof Error && err.message ? err.message : "Couldn't start the on-ramp. Try again.");
        setPhase("error");
      }
    })();

    return () => {
      cancelled = true;
      // The kit's teardown method name isn't relied on; call it if present, then drop whatever it mounted.
      const w = widget as { destroy?: () => void; unmount?: () => void } | null;
      try {
        (w?.destroy ?? w?.unmount)?.call(w);
      } catch {
        // ignore — clearing the container below removes the iframe either way.
      }
      container.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, attempt, address, isCircle]);

  if (phase === "success") {
    return (
      <ReceiptCard
        status="success"
        title="Deposit received"
        subtitle="Your purchase settled on Arc Testnet (sandbox). Your balance has been refreshed."
        rows={[
          { label: "Network", value: "Arc Testnet" },
          { label: "Destination", value: `${address.slice(0, 6)}…${address.slice(-4)}`, mono: true },
          ...(orderId ? [{ label: "Order", value: orderId, mono: true }] : []),
        ]}
        onDone={onClose}
      />
    );
  }

  if (phase === "error") {
    return (
      <div className="space-y-3">
        <p className="text-[11px] text-ink-muted">Sandbox / test mode only — use test payment details, no real funds.</p>
        <ErrorNotice message={errorMsg} />
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setAttempt((n) => n + 1);
            setPhase("open");
          }}
          className="btn-vlite-primary w-full"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-ink-muted">
        Sandbox / test mode only — use test payment details, no real funds. Funds go to your Arc Testnet address.
      </p>
      {!ready && (
        <div className="flex items-center justify-center gap-2 py-4 text-sm text-ink-muted">
          <Loader2 size={16} className="animate-spin" /> Starting…
        </div>
      )}
      <div ref={containerRef} className="w-full h-[560px] overflow-hidden rounded-xl" />
    </div>
  );
}

/** Bottom sheet titled "Buy with card" (same sheet as Home Add funds / Transfer funds) that hosts the Circle on-ramp widget. */
export function BuyWithCardSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { address } = useAccount();
  if (!address) return null;
  return (
    <HomeActionSheet open={open} title="Buy with card" onClose={onClose}>
      <OnrampFlow address={address} onClose={onClose} />
    </HomeActionSheet>
  );
}
