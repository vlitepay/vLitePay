import { OG_SIZE, renderOgCard } from "@/lib/ogImage";

export const alt = "vLitePay: Your money. Local rails. One wallet.";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Default link preview image for every page that does not set its own. */
export default async function Image() {
  return renderOgCard({
    title: "Your money. Local rails. One wallet.",
    subtitle: "Pay a username. Trade USDC for local cash in escrow. Top up airtime and data.",
  });
}
