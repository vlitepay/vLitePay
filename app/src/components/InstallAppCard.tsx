"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";

const SNOOZE_KEY = "vlitepay-install-snooze-until";
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

/**
 * A slim, dismissible "Install vLitePay" row on Home. Android and desktop Chrome get a one-tap Install button; iPhone and iPad get
 * the two Share-sheet steps, because Safari has no install button to call. Hidden once installed, and snoozed for 14 days if closed.
 */
export function InstallAppCard() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [snoozed, setSnoozed] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    try {
      const until = Number(window.localStorage.getItem(SNOOZE_KEY) ?? 0);
      setSnoozed(Date.now() < until);
    } catch {
      setSnoozed(false);
    }
    setInstalled(isStandalone());
    setIos(isIos());

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function snooze() {
    setSnoozed(true);
    try {
      window.localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
    } catch {
      // Storage unavailable: it is only hidden for this visit.
    }
  }

  async function install() {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    setPromptEvent(null);
    if (choice.outcome === "dismissed") snooze();
  }

  const canInstall = !!promptEvent || ios;
  if (installed || snoozed || !canInstall) return null;

  return (
    <div className="glass-panel p-4">
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 shrink-0 rounded-full bg-vlite-gradient text-white flex items-center justify-center">
          <Download size={18} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Install vLitePay</p>
          <p className="text-xs text-ink-muted">One tap from your home screen, full screen like an app.</p>
        </div>
        {promptEvent ? (
          <button type="button" onClick={install} className="btn-vlite-primary !rounded-full !px-4 !py-2 text-sm min-h-[40px]">
            Install
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowSteps((v) => !v)}
            aria-expanded={showSteps}
            className="rounded-full glass-panel-flush px-4 min-h-[40px] text-sm font-semibold"
          >
            How
          </button>
        )}
        <button type="button" onClick={snooze} aria-label="Dismiss" className="h-10 w-10 -mr-2 shrink-0 flex items-center justify-center text-ink-muted">
          <X size={16} />
        </button>
      </div>
      {showSteps && !promptEvent && (
        <p className="mt-3 flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted">
          Tap <Share size={13} aria-label="Share" className="text-vlite-purple dark:text-vlite-cyan" /> in your browser, then choose
          <span className="font-semibold text-ink-light dark:text-ink-dark">Add to Home Screen</span>.
        </p>
      )}
    </div>
  );
}
