import Link from "next/link";
import { Landmark, QrCode, Repeat, ArrowDownUp } from "lucide-react";

// Icon tint only (the tile stays the same glass); P2P Trade keeps its filled gradient and is the only filled button.
const ACTIONS = [
  { label: "Bank", href: "/transfer?tab=bank", icon: Landmark, tint: "text-vlite-cyan", tourKey: "bank" },
  { label: "Deposit", href: "/transfer?tab=deposit", icon: QrCode, tint: "text-violet-400", tourKey: "deposit" },
  { label: "P2P Trade", href: "/p2p", icon: Repeat, highlight: true, tint: "", tourKey: "p2p" },
  { label: "Swap", href: "/transfer?tab=swap", icon: ArrowDownUp, tint: "text-vlite-purple", tourKey: "swap" },
];

export function QuickActions() {
  return (
    <div className="grid grid-cols-4 gap-3">
      {ACTIONS.map((action) => (
        <Link
          key={action.label}
          href={action.href}
          data-tour={action.tourKey}
          className="group glass-panel action-stroke !border-transparent !shadow-none flex flex-col items-center gap-2 py-4 transition-all duration-150 ease-out hover:-translate-y-0.5 active:scale-95 active:brightness-95"
        >
          <div
            className={
              action.highlight
                ? "h-11 w-11 rounded-2xl bg-vlite-gradient flex items-center justify-center text-white transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
                : "h-11 w-11 rounded-2xl glass-panel-flush flex items-center justify-center transition-transform duration-150 group-hover:scale-110 group-active:scale-95"
            }
          >
            <action.icon size={19} className={action.tint} />
          </div>
          <span className="text-xs font-medium text-center leading-tight">{action.label}</span>
        </Link>
      ))}
    </div>
  );
}
