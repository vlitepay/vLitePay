"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";

/**
 * Counts smoothly from the previously shown number to `value` whenever it changes (first load counts up from 0).
 * Display only: `format` is the app's own currency formatter, so the final text is always exactly what it would have shown.
 */
export function AnimatedAmount({
  value,
  format,
  className,
  splitDecimals = false,
}: {
  value: number;
  format: (n: number) => string;
  className?: string;
  /** Renders the cents smaller and softer than the whole amount (display only; the text is unchanged). */
  splitDecimals?: boolean;
}) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const shownRef = useRef(shown);

  useEffect(() => {
    if (reduce) {
      shownRef.current = value;
      setShown(value);
      return;
    }
    const controls = animate(shownRef.current, value, {
      duration: 0.9,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        shownRef.current = v;
        setShown(v);
      },
    });
    return () => controls.stop();
  }, [value, reduce]);

  const text = format(shown);
  const m = splitDecimals ? /^(.*?)(\.\d+)(\D*)$/.exec(text) : null;
  if (!m) return <span className={className}>{text}</span>;
  return (
    <span className={className}>
      {m[1]}
      <span className="text-[0.5em] font-semibold opacity-55">{m[2]}</span>
      {m[3]}
    </span>
  );
}
