"use client";

import { Search, X } from "lucide-react";

export function FaqSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative sheet-card !py-0 !px-0 overflow-hidden">
      <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={'Search FAQs. E.g. "dispute", "timer", "fee"…'}
        className="w-full rounded-2xl pl-10 pr-9 py-3.5 bg-transparent text-sm outline-none focus:ring-0"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-light dark:hover:text-ink-dark"
          aria-label="Clear search"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
