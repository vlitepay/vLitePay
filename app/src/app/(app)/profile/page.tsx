"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAccount } from "wagmi";
import { SegmentedTabs } from "@/components/SegmentedTabs";
import { buildPayLink } from "@/lib/payLink";
import { ShieldCheck, ChevronRight, Link2, LogIn, LifeBuoy, Save, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { motion } from "framer-motion";
import clsx from "clsx";
import { useAdminRole } from "@/hooks/useAdminRole";
import { registerCircleChainTools } from "@/lib/circleAddChains";
import { useMyUsername } from "@/hooks/useUsernameRegistry";
import { useProfileStore } from "@/store/useProfileStore";
import { AvatarUpload } from "@/components/profile/AvatarUpload";
import { BioEditor } from "@/components/profile/BioEditor";
import { SocialLinksEditor } from "@/components/profile/SocialLinksEditor";
import { BankDetailsEditor } from "@/components/profile/BankDetailsEditor";
import { MerchantApplicationCard } from "@/components/profile/MerchantApplicationCard";
import { TradeHistoryList } from "@/components/profile/TradeHistoryList";
import { ProfileCompletenessCard } from "@/components/profile/ProfileCompletenessCard";

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

type ProfileTab = "history" | "settings";

export default function ProfilePage() {
  // Console-only helper for the one-time multi-chain wallet upgrade (vlitepayChainWallets.check / .add). No UI, nothing automatic.
  useEffect(() => {
    registerCircleChainTools();
  }, []);

  const { address, isConnected } = useAccount();
  const { canAccessAdmin } = useAdminRole();
  const { data: username } = useMyUsername();
  const profile = useProfileStore((s) => s.getProfile(address));
  const loadFromSupabase = useProfileStore((s) => s.loadFromSupabase);
  const saveToSupabase = useProfileStore((s) => s.saveToSupabase);
  const [tab, setTab] = useState<ProfileTab>("settings");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "success" | "error">("idle");
  const [saveError, setSaveError] = useState<string | null>(null);

  // Explicit, user-triggered only — never called automatically on edits.
  // One direct upsert (see useProfileStore.saveToSupabase): no wallet
  // sheet, no personal_sign, no tx, no extra modal. Deliberately scoped to
  // just avatar/bio/socials — bank details aren't part of this button and
  // keep working exactly as they already do (local-only, shared only when
  // explicitly posted into a trade chat).
  async function handleSave() {
    if (!address) return;
    setSaveStatus("saving");
    setSaveError(null);
    const result = await saveToSupabase(address, {
      avatarDataUrl: profile.avatarDataUrl,
      bio: profile.bio,
      socials: profile.socials,
    });
    if (result.ok) {
      setSaveStatus("success");
    } else {
      setSaveStatus("error");
      setSaveError(result.error);
    }
  }

  // Best-effort Supabase load on mount when a wallet is connected. Purely
  // additive/read-only — loadFromSupabase never throws and only fills in
  // fields the local store doesn't already have, so if this fails or
  // Supabase is unavailable, the page renders exactly as it did before
  // this effect existed (local data only). No signature/write flow is
  // triggered here.
  useEffect(() => {
    if (!address) return;
    loadFromSupabase(address);
  }, [address, loadFromSupabase]);

  // One tap to copy the personal pay link (/@username) that anyone can open to pay you.
  const [linkCopied, setLinkCopied] = useState(false);
  async function copyPayLink() {
    if (!username) return;
    try {
      await navigator.clipboard.writeText(buildPayLink({ username: String(username) }));
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // Clipboard can be unavailable (permissions); the Request sheet on Home shows the link to copy by hand.
    }
  }

  if (!isConnected) {
    return (
      <div className="glass-panel p-8 text-center space-y-3 mt-4">
        <LogIn className="mx-auto text-vlite-indigo" size={26} />
        <h1 className="font-display text-xl font-semibold">Profile</h1>
        <p className="text-sm text-ink-muted">Connect your wallet to view and edit your profile.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-slide-up pb-6">
      <SegmentedTabs
        layoutId="profile-tabs"
        value={tab}
        onChange={setTab}
        options={[
          { value: "history", label: "History" },
          { value: "settings", label: "Settings" },
        ]}
      />

      {tab === "history" ? (
        <TradeHistoryList />
      ) : (
        <div className="space-y-4">
          <ProfileCompletenessCard hasUsername={!!username} hasAvatar={!!profile.avatarDataUrl} />

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-panel rounded-[2rem] relative overflow-hidden p-6 text-center space-y-3"
          >
            <div className="portfolio-wash absolute inset-0" aria-hidden />
            <div className="relative space-y-3">
              <AvatarUpload />
              <div>
                <p className="text-xl font-bold tracking-tight">{username ? `@${username}` : shortAddr(address!)}</p>
                {username && <p className="text-xs text-ink-muted tech-mono">{shortAddr(address!)}</p>}
              </div>
              {username && (
                <button
                  type="button"
                  onClick={copyPayLink}
                  className="mx-auto inline-flex items-center gap-1.5 rounded-full glass-panel-flush px-4 min-h-[44px] text-xs font-semibold"
                >
                  {linkCopied ? <CheckCircle2 size={14} className="text-success" /> : <Link2 size={14} />}
                  {linkCopied ? "Pay link copied" : "Copy my pay link"}
                </button>
              )}
              <BioEditor />
            </div>
          </motion.div>

          <div className="glass-panel p-5">
            <SocialLinksEditor />
          </div>

          <div className="glass-panel p-5">
            <BankDetailsEditor />
          </div>

          <div className="glass-panel p-4 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2.5 text-sm font-medium">
                <Save size={16} className="text-vlite-cyan" /> Save profile
              </span>
              <button
                type="button"
                onClick={handleSave}
                disabled={saveStatus === "saving"}
                className={clsx(
                  "px-4 py-2 rounded-xl text-xs font-semibold transition-colors",
                  saveStatus === "saving"
                    ? "bg-white/5 text-ink-muted cursor-not-allowed"
                    : "bg-vlite-gradient text-white hover:opacity-90"
                )}
              >
                {saveStatus === "saving" ? (
                  <span className="flex items-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" /> Saving…
                  </span>
                ) : (
                  "Save profile"
                )}
              </button>
            </div>
            {saveStatus === "success" && (
              <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Saved.
              </p>
            )}
            {saveStatus === "error" && saveError && (
              <p className="text-xs text-red-400 flex items-center gap-1.5">
                <AlertCircle size={14} /> {saveError}
              </p>
            )}
          </div>

          <MerchantApplicationCard />

          <Link href="/support" className="glass-panel flex items-center justify-between p-4 hover:-translate-y-0.5 transition-transform">
            <span className="flex items-center gap-2.5 text-sm font-medium">
              <LifeBuoy size={16} className="text-vlite-cyan" /> FAQ &amp; Support
            </span>
            <ChevronRight size={16} className="text-ink-muted" />
          </Link>

          {canAccessAdmin && (
            <Link href="/admin" className="glass-panel flex items-center justify-between p-4 hover:-translate-y-0.5 transition-transform">
              <span className="flex items-center gap-2.5 text-sm font-medium">
                <ShieldCheck size={16} className="text-vlite-cyan" /> Admin panel
              </span>
              <ChevronRight size={16} className="text-ink-muted" />
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
