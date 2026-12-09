import type { ReactNode } from "react";

/** One consistent label above each Home section: small, muted, with an optional action on the right. */
export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 mb-2">
      <h2 className="text-sm font-semibold text-ink-muted">{title}</h2>
      {action}
    </div>
  );
}
