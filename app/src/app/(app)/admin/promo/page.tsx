"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Megaphone } from "lucide-react";
import { AdminGate } from "@/components/admin/AdminGate";
import { PROMO_LIMITS, parsePromoInput, type PromoBgMode } from "@/lib/promoConfig";
import { PromoCard } from "@/components/PromoCard";

const inputClass =
  "w-full mt-1 rounded-xl px-3 py-2 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan";

/**
 * Admin -> Home promo. One promo for everyone: enabled, title, body, optional button label + link. Saved on the server
 * (table home_promo) through /api/admin/promo, which is guarded by the existing admin secret (INDEXER_SYNC_SECRET, the same one
 * /api/admin/index-sync uses). The secret is typed here and kept only in this page's memory — never stored.
 */
export default function AdminPromoPage() {
  const [secret, setSecret] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaHref, setCtaHref] = useState("");
  const [bgMode, setBgMode] = useState<PromoBgMode>("gradient");
  const [bgImageUrl, setBgImageUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  async function load() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/promo", { headers: { "x-indexer-secret": secret }, cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ kind: "error", text: json?.error ?? "Could not load" });
        return;
      }
      const c = json.config;
      setEnabled(!!c.enabled);
      setTitle(c.title ?? "");
      setBody(c.body ?? "");
      setCtaLabel(c.ctaLabel ?? "");
      setCtaHref(c.ctaHref ?? "");
      setBgMode(c.bgMode === "image" ? "image" : "gradient");
      setBgImageUrl(c.bgImageUrl ?? "");
      setMessage({ kind: "ok", text: "Loaded the saved promo." });
    } catch {
      setMessage({ kind: "error", text: "Network error" });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const draft = { enabled, title, body, ctaLabel, ctaHref, bgMode, bgImageUrl };
    const parsed = parsePromoInput(draft);
    if (!parsed.ok) {
      setMessage({ kind: "error", text: parsed.error });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/promo", {
        method: "PUT",
        headers: { "Content-Type": "application/json", "x-indexer-secret": secret },
        body: JSON.stringify(parsed.value),
      });
      const json = await res.json().catch(() => ({}));
      setMessage(res.ok ? { kind: "ok", text: enabled ? "Saved. The promo is live on Home." : "Saved. The promo is off." } : { kind: "error", text: json?.error ?? "Could not save" });
    } catch {
      setMessage({ kind: "error", text: "Network error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminGate requireOwner>
      <div className="space-y-4 animate-slide-up pb-6">
        <Link href="/admin" className="flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink-light dark:hover:text-ink-dark">
          <ArrowLeft size={15} /> Back to admin
        </Link>
        <h1 className="font-display text-xl font-semibold flex items-center gap-2">
          <Megaphone size={20} className="text-vlite-purple" /> Home promo
        </h1>

        <div className="glass-panel p-4 space-y-3">
          <div>
            <label className="text-xs text-ink-muted">Admin secret</label>
            <div className="flex gap-2">
              <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="INDEXER_SYNC_SECRET" className={inputClass} autoComplete="off" />
              <button onClick={load} disabled={!secret || busy} className="btn-vlite-secondary mt-1 !py-2 !px-4 text-sm shrink-0">
                Load
              </button>
            </div>
            <p className="text-[11px] text-ink-muted mt-1">The same admin secret as the indexer sync. Used for this request only, never stored.</p>
          </div>

          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="font-medium">Show on Home</span>
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-5 w-5 accent-[#22d3ee]" />
          </label>

          <div>
            <label className="text-xs text-ink-muted">Title</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={PROMO_LIMITS.title} className={inputClass} />
          </div>
          <div>
            <label className="text-xs text-ink-muted">Short body</label>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={PROMO_LIMITS.body} rows={3} className={`${inputClass} resize-none`} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-ink-muted">Button label (optional)</label>
              <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={PROMO_LIMITS.ctaLabel} className={inputClass} />
            </div>
            <div>
              <label className="text-xs text-ink-muted">Button link (optional)</label>
              <input value={ctaHref} onChange={(e) => setCtaHref(e.target.value)} placeholder="/transfer or https://…" className={inputClass} />
            </div>
          </div>
          <p className="text-[11px] text-ink-muted">Link: an internal path like /transfer, /p2p or /topup, or an https:// address. Users can dismiss it on their own device; saving a change shows it again.</p>

          <div>
            <label className="text-xs text-ink-muted">Card background</label>
            <div className="flex gap-2 mt-1">
              {([
                { id: "gradient", label: "Cyan-purple" },
                { id: "image", label: "Image" },
              ] as const).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setBgMode(o.id)}
                  aria-pressed={bgMode === o.id}
                  className={
                    bgMode === o.id
                      ? "rounded-full px-4 py-1.5 text-xs font-semibold bg-vlite-navy-light text-white"
                      : "rounded-full px-4 py-1.5 text-xs font-medium bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-ink-muted"
                  }
                >
                  {o.label}
                </button>
              ))}
            </div>
            {bgMode === "image" && (
              <>
                <input value={bgImageUrl} onChange={(e) => setBgImageUrl(e.target.value)} placeholder="https://… or /marketing/promo.webp" className={inputClass} />
                <p className="text-[11px] text-ink-muted mt-1">An https:// image address, or a file already in the app's public folder. A dark layer is added so the text stays readable.</p>
              </>
            )}
          </div>

          <div>
            <p className="text-xs text-ink-muted mb-1.5">Preview</p>
            <div className="max-w-xs mx-auto">
              <PromoCard promo={{ title: title || "Your title", body, ctaLabel, ctaHref, bgMode, bgImageUrl, version: "preview" }} />
            </div>
          </div>

          {message && <p className={message.kind === "ok" ? "text-xs text-success" : "text-xs text-danger"}>{message.text}</p>}

          <button onClick={save} disabled={!secret || busy} className="btn-vlite-primary w-full">
            {busy ? "Saving…" : "Save promo"}
          </button>
        </div>
      </div>
    </AdminGate>
  );
}
