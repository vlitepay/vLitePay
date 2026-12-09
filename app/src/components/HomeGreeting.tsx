"use client";

import { useEffect, useState } from "react";
import { useMyUsername } from "@/hooks/useUsernameRegistry";

function greetingFor(hour: number): string {
  if (hour < 5) return "Good night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** One quiet line above the balance card: time-of-day greeting plus your @username when you have one. */
export function HomeGreeting() {
  const { data: username } = useMyUsername();
  // Computed after mount so the server and browser never disagree about the hour.
  const [greeting, setGreeting] = useState<string | null>(null);
  useEffect(() => setGreeting(greetingFor(new Date().getHours())), []);

  if (!greeting) return <div className="h-5" aria-hidden />;
  const name = typeof username === "string" && username ? `, @${username}` : "";
  return (
    <p className="px-1 text-sm text-ink-muted">
      {greeting}
      <span className="font-semibold text-ink-light dark:text-ink-dark">{name}</span>
    </p>
  );
}
