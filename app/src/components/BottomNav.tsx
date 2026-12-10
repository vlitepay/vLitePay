"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { ArrowLeftRight, Home, Repeat, Smartphone, User } from "lucide-react";
import { NAV_ITEMS } from "@/lib/constants";

const ICONS = { home: Home, transfer: ArrowLeftRight, p2p: Repeat, airtime: Smartphone, profile: User };

export function BottomNav() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 md:hidden pb-[env(safe-area-inset-bottom)]">
      <div className="mx-3 mb-3 nav-glass px-2 py-1 flex items-center justify-between">
        {NAV_ITEMS.map((item) => {
          const Icon = ICONS[item.key];
          const active = pathname === item.href;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={clsx(
                "flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-1.5 min-h-[48px] transition-colors",
                active ? "text-vlite-purple dark:text-vlite-cyan bg-vlite-purple/10 dark:bg-vlite-cyan/10" : "text-ink-muted"
              )}
            >
              <div className={clsx("relative", active && "drop-shadow-[0_0_8px_rgba(124,58,237,0.5)]")}>
                <Icon size={20} strokeWidth={active ? 2.4 : 2} />
              </div>
              <span className="text-[11px] font-medium">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
