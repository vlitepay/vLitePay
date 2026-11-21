/**
 * Accepted payment-method LABELS for P2P offers — names only (never account numbers). They ride inside the existing on-chain
 * `terms` string as one trailing line, so no contract/ABI change and old offers without it keep working unchanged:
 *
 *   <human terms, any text>
 *   PAY:Opay,Kuda,Bank transfer
 */
export const PAYMENT_METHODS = ["Bank transfer", "Opay", "PalmPay", "Kuda", "Access", "Moniepoint", "Other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const PAY_LINE = /^PAY:(.*)$/;
const MAX_LABEL = 24;

/** Labels are names only: no commas/newlines (they would break the line format) and a short length. */
export function sanitizePaymentLabel(raw: string): string {
  return raw.replace(/[\r\n,]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL);
}

/** Splits an offer's terms into the human text and the PAY: labels. No trailing PAY: line -> text is unchanged and methods is []. */
export function parseTerms(terms: string | undefined | null): { text: string; methods: string[] } {
  const raw = terms ?? "";
  const lines = raw.split("\n");
  // Last non-empty line only — a "PAY:" in the middle of someone's prose is just prose.
  let last = lines.length - 1;
  while (last >= 0 && lines[last].trim() === "") last--;
  const match = last >= 0 ? lines[last].trim().match(PAY_LINE) : null;
  if (!match) return { text: raw, methods: [] };
  const methods = Array.from(new Set(match[1].split(",").map(sanitizePaymentLabel).filter(Boolean)));
  return { text: lines.slice(0, last).join("\n").trimEnd(), methods };
}

/** Human text + selected labels -> the string stored on-chain. Nothing selected -> no PAY line at all. */
export function buildTerms(humanText: string, methods: string[]): string {
  // Any trailing PAY: line typed into the text box is dropped so there is only ever one, the generated one.
  const text = parseTerms(humanText).text.trimEnd();
  const labels = Array.from(new Set(methods.map(sanitizePaymentLabel).filter(Boolean)));
  if (labels.length === 0) return text;
  return text ? `${text}\nPAY:${labels.join(",")}` : `PAY:${labels.join(",")}`;
}
