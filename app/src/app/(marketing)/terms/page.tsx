import type { Metadata } from "next";
import { OG_IMAGE } from "@/lib/ogImage";
import { LegalPage } from "@/components/marketing/LegalPage";

export const metadata: Metadata = {
  title: "Terms",
  description: "The terms for using vLitePay.",
  alternates: { canonical: "/terms" },
  openGraph: { type: "article", siteName: "vLitePay", title: "Terms | vLitePay", description: "The terms for using vLitePay.", url: "/terms", images: [OG_IMAGE] },
  twitter: { card: "summary_large_image", title: "Terms | vLitePay", description: "The terms for using vLitePay.", images: [OG_IMAGE.url] },
};

const PARAGRAPHS = [
  "vLitePay is a technology platform that lets you move and use stablecoins. It is not a bank and does not hold a banking licence. Your balance is a stablecoin balance on a public chain, not a bank deposit. vLitePay does not custody your funds and does not hold your seed phrase or private key.",
  "You must be 18 or over. One account per person. You are responsible for your wallet and your username.",
  "The app lets you send by username or address, hold a P2P trade in escrow, swap tokens, buy airtime and data, deposit into an optional Earn vault, and buy USDC with a card.",
  "In a P2P trade the crypto remains in escrow until release. Fiat is settled directly with the merchant. Every trade has a reference number, a timer, and a dispute path. vLitePay is not the buyer or the seller.",
  "Earn is optional. You can withdraw back to the same wallet at any time. Yield can change and is not guaranteed.",
  "Buying with a card is an on-ramp. You pay the card provider and receive USDC in the app. vLitePay does not process the card payment. Card fees, limits, and verification are set by the provider. Once the USDC arrives it follows the same rules as any other balance.",
  "The fee shown before you confirm is the fee that applies. A confirmed on-chain transfer cannot be cancelled. Sending to the wrong address or wrong username is your responsibility.",
  "vLitePay may pause an action if a dispute or the law requires it. vLitePay is not liable for merchant fiat that never arrives, a chain halt, a change in yield, or a card purchase that fails with the provider.",
  "Contact support@vlitepay.com. Governing law is Nigeria.",
] as const;

export default function TermsPage() {
  return <LegalPage title="Terms" paragraphs={PARAGRAPHS} />;
}
