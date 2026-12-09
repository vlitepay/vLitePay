import type { MetadataRoute } from "next";

/** Web app manifest: lets people install vLitePay to their home screen and open it full screen like a native app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "vLitePay",
    short_name: "vLitePay",
    description: "Your money. Local rails. One wallet.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0B0E1A",
    theme_color: "#0B0E1A",
    categories: ["finance", "business"],
    icons: [
      { src: "/icons/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Send", short_name: "Send", url: "/transfer?tab=send", icons: [{ src: "/icons/pwa/icon-192.png", sizes: "192x192" }] },
      { name: "P2P", short_name: "P2P", url: "/p2p", icons: [{ src: "/icons/pwa/icon-192.png", sizes: "192x192" }] },
      { name: "Top up", short_name: "Top up", url: "/topup", icons: [{ src: "/icons/pwa/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
