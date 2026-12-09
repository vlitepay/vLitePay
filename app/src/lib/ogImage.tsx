import { ImageResponse } from "next/og";
import { OG_MARK_DATA_URL } from "@/lib/ogMark";

export const OG_SIZE = { width: 1200, height: 630 } as const;

/**
 * The shared 1200x630 share card used for link previews on X, Telegram, WhatsApp, Facebook, LinkedIn, Slack, Discord and
 * iMessage. Dark brand background, the mark, a headline and a small footer line. Only flex layout, which is what Satori supports.
 */
export function renderOgCard(opts: { mark?: string; eyebrow?: string; title: string; subtitle: string; footer?: string }) {
  const { mark = OG_MARK_DATA_URL, eyebrow, title, subtitle, footer = "vlitepay.com" } = opts;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          color: "#F4F5FA",
          backgroundColor: "#0B0E1A",
          backgroundImage:
            "radial-gradient(circle at 12% 0%, rgba(34,211,238,0.32), rgba(11,14,26,0) 55%), radial-gradient(circle at 100% 100%, rgba(124,58,237,0.42), rgba(11,14,26,0) 60%)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mark} width={84} height={84} alt="" style={{ borderRadius: 42 }} />
          <div style={{ display: "flex", fontSize: 44, fontWeight: 800, letterSpacing: -1 }}>vLitePay</div>
          {eyebrow ? (
            <div
              style={{
                display: "flex",
                marginLeft: 12,
                padding: "8px 18px",
                borderRadius: 999,
                fontSize: 24,
                fontWeight: 600,
                color: "#22D3EE",
                border: "2px solid rgba(34,211,238,0.45)",
              }}
            >
              {eyebrow}
            </div>
          ) : null}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", fontSize: 80, fontWeight: 800, letterSpacing: -3, lineHeight: 1.05, maxWidth: 1000 }}>{title}</div>
          <div style={{ display: "flex", fontSize: 38, color: "#A3A8BB", lineHeight: 1.3, maxWidth: 980 }}>{subtitle}</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 14 }}>
            {["Send", "Trade", "Top up"].map((label) => (
              <div
                key={label}
                style={{
                  display: "flex",
                  padding: "10px 22px",
                  borderRadius: 999,
                  fontSize: 26,
                  fontWeight: 600,
                  backgroundColor: "rgba(255,255,255,0.08)",
                  border: "1px solid rgba(255,255,255,0.16)",
                }}
              >
                {label}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 600, color: "#22D3EE" }}>{footer}</div>
        </div>
      </div>
    ),
    { ...OG_SIZE }
  );
}

/** Explicit image entries for pages that set their own openGraph/twitter (a page-level openGraph replaces the inherited one, images included). */
export const OG_IMAGE = { url: "/opengraph-image", width: OG_SIZE.width, height: OG_SIZE.height, alt: "vLitePay: Your money. Local rails. One wallet." } as const;
