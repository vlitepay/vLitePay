"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Check, ChevronDown, CreditCard, Loader2, X } from "lucide-react";
import clsx from "clsx";
import { createOnrampKit, fetchOnrampSession } from "@circle-fin/onramp-kit";
import { TOKENS, TokenSymbol } from "@/lib/constants";
import { TokenIcon } from "@/components/TokenIcon";
import { useMyUsername } from "@/hooks/useUsernameRegistry";
import { BrandMark } from "@/components/BrandMark";
import { ReceiptCard } from "@/components/ReceiptCard";
import { useTokenBalances } from "@/hooks/useTokenBalances";
import { getCircleSession } from "@/lib/circleSession";

type OnrampPhase = "idle" | "open" | "success" | "error";

/**
 * Circle Onramp Kit (sandbox/test) — buy USDC/EURC with card or bank, delivered to the user's Arc address. The server
 * mints the session (/api/onramp/sessions, API key stays server-side); this mounts Circle's hosted widget in-panel.
 * No wallet adapter is involved. Lives on the Deposit tab only.
 */
function OnrampBuy({ address, cardClass }: { address: `0x${string}`; cardClass: string }) {
  const { connector } = useAccount();
  const { refetch: refetchBalances } = useTokenBalances();
  const [phase, setPhase] = useState<OnrampPhase>("idle");
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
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
            setOrderId(typeof payload?.orderId === "string" ? payload.orderId : null);
            setPhase("success");
            refetchBalances();
          },
          onSessionExpired: () => {
            if (cancelled) return;
            setErrorMsg("This session expired. Start again to continue.");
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

  function start() {
    setErrorMsg(null);
    setAttempt((n) => n + 1);
    setPhase("open");
  }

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
        onDone={() => setPhase("idle")}
      />
    );
  }

  if (phase === "idle" || phase === "error") {
    return (
      <div className={clsx(cardClass, "z-10 space-y-3")}>
        <button type="button" onClick={start} className="btn-vlite-primary w-full">
          <CreditCard size={16} />
          Buy with card or bank
        </button>
        {phase === "error" && errorMsg && <p className="text-xs text-danger">{errorMsg}</p>}
        <p className="text-[11px] text-ink-muted">Sandbox / test mode only — use test payment details, no real funds.</p>
      </div>
    );
  }

  return (
    <div className={clsx(cardClass, "z-10 space-y-3")}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Buy with card or bank</p>
        <button type="button" onClick={() => setPhase("idle")} aria-label="Close" className="text-ink-muted">
          <X size={18} />
        </button>
      </div>
      <p className="text-[11px] text-ink-muted text-left">
        Sandbox / test mode only. Funds go to your Arc Testnet address above.
      </p>
      {!ready && (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-ink-muted">
          <Loader2 size={16} className="animate-spin" /> Starting…
        </div>
      )}
      <div ref={containerRef} className="w-full h-[600px] overflow-hidden rounded-xl" />
    </div>
  );
}

export function DepositPanel() {
  const { address } = useAccount();
  const { data: username } = useMyUsername();
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: PointerEvent) {
      if (!pickerRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [menuOpen]);

  function copy() {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  if (!address) {
    return <div className="glass-panel p-8 text-center text-sm text-ink-muted">Connect your wallet to deposit.</div>;
  }

  // Same card treatment and gap as the Swap screen: no inset top-edge line.
  const cardClass =
    "relative rounded-2xl border border-black/[0.06] dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] backdrop-blur-xl p-4";

  return (
    <div className="flex flex-col gap-4 text-center">
      {/* Card 1 — Receive */}
      <div className={clsx(cardClass, "z-20 space-y-4")}>
      <div ref={pickerRef} className="relative flex justify-center">
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={menuOpen}
          className="glass-panel-flush rounded-2xl pl-2.5 pr-2 py-1.5 flex items-center gap-2"
        >
          <TokenIcon symbol={token} size={24} />
          <span className="font-semibold text-sm">{token}</span>
          <ChevronDown size={16} className="text-ink-muted" />
        </button>
        {menuOpen && (
          <div className="menu-panel absolute left-1/2 -translate-x-1/2 top-full mt-2 z-30 w-44 p-1 space-y-0.5 text-left" role="listbox">
            {(Object.keys(TOKENS) as TokenSymbol[]).map((t) => (
              <button
                key={t}
                type="button"
                role="option"
                aria-selected={token === t}
                onClick={() => {
                  setToken(t);
                  setMenuOpen(false);
                }}
                className={clsx(
                  "w-full rounded-xl px-3 py-2 flex items-center gap-2 text-sm font-semibold transition-colors",
                  token === t ? "bg-vlite-navy-light text-white" : "hover:bg-black/5 dark:hover:bg-white/10"
                )}
              >
                <TokenIcon symbol={t} size={20} />
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative inline-block mx-auto p-4 rounded-3xl bg-white">
        <QRCodeSVG value={address} size={200} fgColor="#0B0E1A" bgColor="#FFFFFF" level="M" />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="bg-white rounded-xl p-1 shadow-lg">
            <BrandMark size={32} />
          </div>
        </div>
      </div>

      <div>
        {username && <p className="font-semibold">@{username}</p>}
        <p className="stat-mono text-sm text-ink-muted break-all mt-1">{address}</p>
      </div>

      <button onClick={copy} className="btn-vlite-secondary mx-auto !py-2 text-sm">
        {copied ? <Check size={15} className="text-success" /> : <Copy size={15} />}
        {copied ? "Copied" : "Copy address"}
      </button>
      </div>

      {/* On-ramp (Circle Onramp Kit, sandbox) */}
      <OnrampBuy address={address} cardClass={cardClass} />

      {/* Card 2 — Warning */}
      <div className={clsx(cardClass, "z-10")}>
        <p className="text-[11px] text-ink-muted">
          Only send {token} on <span className="font-medium">Arc Testnet</span> to this address. Sending other assets or
          networks may result in permanent loss.
        </p>
      </div>
    </div>
  );
}
