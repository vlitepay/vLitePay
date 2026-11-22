/**
 * Accepted payment-method LABELS for P2P offers — names only (never account numbers). They ride inside the existing on-chain
 * `terms` string as one trailer, so no contract/ABI change and old offers without it keep working unchanged:
 *
 *   Fast release, online 9am-9pm WAT PAY:Opay,Kuda,Bank transfer
 *
 * The trailer is " PAY:" + comma-separated labels at the very end of the terms. Offers saved earlier with the same text on its
 * own last line ("...\nPAY:Opay,Kuda") are read identically.
 */
export interface PaymentMethodDef {
  id: string;
  label: string;
  /** Glass chip colours, readable on glass-panel in both light and dark. Static strings so Tailwind keeps every class. */
  chipClass: string;
}

const NEUTRAL_CHIP = "bg-slate-500/15 text-slate-700 border-slate-500/30 dark:bg-slate-400/15 dark:text-slate-200 dark:border-slate-300/25";

/** THE list of payment methods (order = order of the chips). Labels are what is written into the terms trailer. */
export const PAYMENT_METHOD_DEFS: readonly PaymentMethodDef[] = [
  { id: "bank", label: "Bank transfer", chipClass: "bg-amber-600/15 text-amber-900 border-amber-700/30 dark:bg-amber-400/15 dark:text-amber-200 dark:border-amber-300/30" },
  { id: "opay", label: "Opay", chipClass: "bg-emerald-500/15 text-emerald-800 border-emerald-600/30 dark:bg-emerald-400/15 dark:text-emerald-200 dark:border-emerald-300/30" },
  { id: "palmpay", label: "Palmpay", chipClass: "bg-violet-500/15 text-violet-800 border-violet-600/30 dark:bg-violet-400/15 dark:text-violet-200 dark:border-violet-300/30" },
  { id: "kuda", label: "Kuda", chipClass: "bg-teal-500/15 text-teal-800 border-teal-600/30 dark:bg-teal-400/15 dark:text-teal-200 dark:border-teal-300/30" },
  { id: "access", label: "Access", chipClass: "bg-rose-500/15 text-rose-800 border-rose-600/30 dark:bg-rose-400/15 dark:text-rose-200 dark:border-rose-300/30" },
  { id: "moniepoint", label: "Moniepoint", chipClass: "bg-blue-500/15 text-blue-800 border-blue-600/30 dark:bg-blue-400/15 dark:text-blue-200 dark:border-blue-300/30" },
  { id: "other", label: "Other", chipClass: NEUTRAL_CHIP },
];

/** Just the labels, in the same order. */
export const PAYMENT_METHODS: string[] = PAYMENT_METHOD_DEFS.map((d) => d.label);

function findDef(label: string): PaymentMethodDef | undefined {
  const l = label.trim().toLowerCase();
  return PAYMENT_METHOD_DEFS.find((d) => d.label.toLowerCase() === l);
}

/** Chip colours for a label; anything not in the list (a custom "Other" name) gets the neutral grey. Matching ignores case. */
export function chipClassFor(label: string): string {
  return findDef(label)?.chipClass ?? NEUTRAL_CHIP;
}

/** A known method written in any casing comes back as its canonical label ("PalmPay" -> "Palmpay"); custom names are unchanged. */
function canonicalLabel(label: string): string {
  return findDef(label)?.label ?? label;
}

// A trailing "PAY:" segment: at the start of the terms or after whitespace/newline, running to the end, with no line break inside it.
const PAY_TRAILER = /(^|\s)PAY:([^\n]*)$/;
const MAX_LABEL = 24;

/** Labels are names only: no commas/newlines (they would break the line format) and a short length. */
export function sanitizePaymentLabel(raw: string): string {
  return raw.replace(/[\r\n,]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL);
}

/** Splits an offer's terms into the human text and the PAY: labels. No trailing PAY: segment -> text is unchanged and methods is []. */
export function parseTerms(terms: string | undefined | null): { text: string; methods: string[] } {
  const raw = (terms ?? "").replace(/\s+$/, "");
  const match = raw.match(PAY_TRAILER);
  if (!match || match.index === undefined) return { text: terms ?? "", methods: [] };
  const methods = Array.from(new Set(match[2].split(",").map(sanitizePaymentLabel).filter(Boolean).map(canonicalLabel)));
  return { text: raw.slice(0, match.index).trimEnd(), methods };
}

/** Human text + selected labels -> the string stored on-chain. Nothing selected -> no PAY line at all. */
export function buildTerms(humanText: string, methods: string[]): string {
  // Any trailing PAY: typed into the text box is dropped so there is only ever one, the generated one.
  const text = parseTerms(humanText).text.trimEnd();
  const labels = Array.from(new Set(methods.map(sanitizePaymentLabel).filter(Boolean).map(canonicalLabel)));
  if (labels.length === 0) return text;
  return text ? `${text} PAY:${labels.join(",")}` : `PAY:${labels.join(",")}`;
}
