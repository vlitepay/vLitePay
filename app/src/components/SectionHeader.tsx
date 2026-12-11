import type { ReactNode } from "react";

/** One consistent label above each Home section: small, muted, with an optional action on the right. */
export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-1 mb-2.5">
      <h2 className="text-[13px] font-semibold tracking-wide text-ink-muted uppercase">
        {title}
      </h2>
      {action}
    </div>
  );
}
