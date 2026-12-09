export type ReceiptImageTheme = "dark" | "light";

export interface ReceiptImageInput {
  theme: ReceiptImageTheme;
  /** "Sent!", "Swapped", "Top up complete"... */
  title: string;
  subtitle?: string;
  rows: { label: string; value: string }[];
  /** Shown under the rows when given, e.g. "9 Dec 2026, 6:24 PM". Omitted for receipts reopened from history. */
  dateLabel?: string;
}

const W = 1080;
const H = 1350;
const PAD = 72;
const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';

const PALETTE = {
  dark: {
    bg: "#0B0E1A",
    orbA: "rgba(34, 211, 238, 0.30)",
    orbB: "rgba(124, 58, 237, 0.34)",
    panel: "rgba(255, 255, 255, 0.06)",
    panelBorder: "rgba(255, 255, 255, 0.12)",
    divider: "rgba(255, 255, 255, 0.10)",
    text: "#F4F5FA",
    muted: "#A3A8BB",
    badgeBg: "rgba(34, 197, 94, 0.18)",
  },
  light: {
    bg: "#F7F8FC",
    orbA: "rgba(34, 211, 238, 0.30)",
    orbB: "rgba(124, 58, 237, 0.26)",
    panel: "rgba(255, 255, 255, 0.86)",
    panelBorder: "rgba(11, 14, 26, 0.08)",
    divider: "rgba(11, 14, 26, 0.08)",
    text: "#0B0E1A",
    muted: "#4A4F62",
    badgeBg: "rgba(34, 197, 94, 0.16)",
  },
} as const;

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Shrinks the font until the text fits `maxWidth`; ellipsis as a last resort. */
function fitText(ctx: CanvasRenderingContext2D, text: string, weight: number, startSize: number, minSize: number, maxWidth: number) {
  let size = startSize;
  ctx.font = `${weight} ${size}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && size > minSize) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${FONT}`;
  }
  let out = text;
  while (ctx.measureText(out).width > maxWidth && out.length > 1) out = out.slice(0, -2);
  return out === text ? text : `${out.trimEnd()}…`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Draws the branded receipt card (1080 x 1350) and returns it as a PNG. Same-origin assets only, so the canvas is never tainted. */
export async function renderReceiptImage(input: ReceiptImageInput): Promise<Blob> {
  const p = PALETTE[input.theme];
  try {
    await Promise.all([document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`500 30px ${FONT}`)]);
  } catch {
    // Falls back to the system font; the card still renders.
  }
  const logo = await loadImage("/brand/vlitepay-mark.png");

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser.");

  // Background and two soft colour orbs.
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);
  const orbA = ctx.createRadialGradient(140, 60, 0, 140, 60, 720);
  orbA.addColorStop(0, p.orbA);
  orbA.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = orbA;
  ctx.fillRect(0, 0, W, H);
  const orbB = ctx.createRadialGradient(W - 100, H - 80, 0, W - 100, H - 80, 780);
  orbB.addColorStop(0, p.orbB);
  orbB.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = orbB;
  ctx.fillRect(0, 0, W, H);

  // Brand header.
  const logoSize = 96;
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(PAD + logoSize / 2, PAD + logoSize / 2, logoSize / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(logo, PAD, PAD, logoSize, logoSize);
    ctx.restore();
  }
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = p.text;
  ctx.font = `700 44px ${FONT}`;
  ctx.fillText("vLitePay", PAD + logoSize + 24, PAD + 48);
  ctx.fillStyle = p.muted;
  ctx.font = `500 28px ${FONT}`;
  ctx.fillText("Payment receipt", PAD + logoSize + 24, PAD + 88);

  // Success badge.
  const cx = W / 2;
  const badgeY = 330;
  ctx.fillStyle = p.badgeBg;
  ctx.beginPath();
  ctx.arc(cx, badgeY, 74, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#22C55E";
  ctx.beginPath();
  ctx.arc(cx, badgeY, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - 22, badgeY + 2);
  ctx.lineTo(cx - 6, badgeY + 19);
  ctx.lineTo(cx + 24, badgeY - 16);
  ctx.stroke();

  // Title, hero amount, optional subtitle.
  const heroRow = input.rows.find((r) => /^(amount|net sent|you sent|sent|paid|total)/i.test(r.label)) ?? input.rows[0];
  const restRows = input.rows.filter((r) => r !== heroRow).slice(0, 6);

  ctx.textAlign = "center";
  ctx.fillStyle = p.text;
  ctx.font = `700 52px ${FONT}`;
  ctx.fillText(fitText(ctx, input.title, 700, 52, 34, W - PAD * 2), cx, 478);

  if (heroRow) {
    const grad = ctx.createLinearGradient(PAD, 0, W - PAD, 0);
    grad.addColorStop(0, "#22D3EE");
    grad.addColorStop(0.55, "#6366F1");
    grad.addColorStop(1, "#7C3AED");
    ctx.fillStyle = grad;
    const heroText = fitText(ctx, heroRow.value, 800, 124, 52, W - PAD * 2 - 40);
    ctx.fillText(heroText, cx, 616);
  }
  if (input.subtitle) {
    ctx.fillStyle = p.muted;
    ctx.font = `500 28px ${FONT}`;
    ctx.fillText(fitText(ctx, input.subtitle, 500, 28, 22, W - PAD * 2), cx, 674);
  }

  // Details panel.
  const rowH = 84;
  const panelTop = 724;
  const panelH = Math.max(1, restRows.length) * rowH + 24;
  roundRectPath(ctx, PAD, panelTop, W - PAD * 2, panelH, 40);
  ctx.fillStyle = p.panel;
  ctx.fill();
  ctx.strokeStyle = p.panelBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  restRows.forEach((row, i) => {
    const baseline = panelTop + 12 + i * rowH + 52;
    ctx.textAlign = "left";
    ctx.fillStyle = p.muted;
    ctx.font = `500 30px ${FONT}`;
    ctx.fillText(row.label, PAD + 40, baseline);
    ctx.textAlign = "right";
    ctx.fillStyle = p.text;
    const value = fitText(ctx, row.value, 600, 32, 22, W - PAD * 2 - 80 - 220);
    ctx.fillText(value, W - PAD - 40, baseline);
    if (i < restRows.length - 1) {
      ctx.fillStyle = p.divider;
      ctx.fillRect(PAD + 40, panelTop + 12 + (i + 1) * rowH, W - PAD * 2 - 80, 2);
    }
  });

  if (input.dateLabel) {
    ctx.textAlign = "center";
    ctx.fillStyle = p.muted;
    ctx.font = `500 26px ${FONT}`;
    ctx.fillText(input.dateLabel, cx, panelTop + panelH + 56);
  }

  // Footer.
  ctx.textAlign = "center";
  ctx.fillStyle = p.muted;
  ctx.font = `500 26px ${FONT}`;
  ctx.fillText("Your money. Local rails. One wallet.", cx, H - 92);
  const footerGrad = ctx.createLinearGradient(cx - 80, 0, cx + 80, 0);
  footerGrad.addColorStop(0, "#22D3EE");
  footerGrad.addColorStop(1, "#7C3AED");
  ctx.fillStyle = footerGrad;
  ctx.fillRect(cx - 80, H - 66, 160, 6);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Couldn't create the image."))), "image/png");
  });
}
