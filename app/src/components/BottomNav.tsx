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
      <div className="mx-3 mb-3 nav-glass px-1.5 py-1.5 flex items-center justify-between">
        {NAV_ITEMS.map((item) => {
          const Icon = ICONS[item.key];
          const active = pathname === item.href;
          return (
            <Link
              key={item.key}
              href={item.href}
              className={clsx(
                "relative flex flex-1 flex-col items-center gap-0.5 rounded-2xl py-2 min-h-[52px] transition-all duration-200",
                active
                  ? "text-vlite-purple dark:text-vlite-cyan"
                  : "text-ink-muted hover:text-ink-light dark:hover:text-ink-dark"
              )}
            >
              {/* Active background pill */}
              <span
                aria-hidden
                className={clsx(
                  "absolute inset-x-1 inset-y-1 rounded-2xl transition-all duration-200",
                  active
                    ? "bg-vlite-purple/12 dark:bg-vlite-cyan/12 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.25)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]"
                    : "bg-transparent"
                )}
              />

              <div
                className={clsx(
                  "relative z-10 transition-transform duration-200",
                  active && "scale-105 drop-shadow-[0_0_10px_rgba(124,58,237,0.45)] dark:drop-shadow-[0_0_10px_rgba(34,211,238,0.4)]"
                )}
              >
                <Icon size={21} strokeWidth={active ? 2.5 : 2} />
              </div>
              <span
                className={clsx(
                  "relative z-10 text-[11px] font-medium tracking-tight transition-colors",
                  active && "font-semibold"
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
