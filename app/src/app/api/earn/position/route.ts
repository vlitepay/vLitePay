import { NextRequest, NextResponse } from "next/server";
import { getEarnPositionReadOnly, isAppKitCircleAdapterConfigured } from "@/lib/appKitEarnServer";
import { addressForRead } from "@/lib/appKitSwapServer";

/**
 * POST /api/earn/position — Circle Digital Wallets only. WalletConnect/
 * injected wallets read their position entirely client-side
 * (lib/appKitEarn.ts's getEarnPosition). A read never uses the signing
 * (UCW) adapter: it takes the wallet address (sent by the client, or
 * resolved from the userToken with the server API key) and reads through
 * a read-only adapter that refuses every signing method, so no Circle
 * challenge can be created here.
 *
 * Never fakes a position: a missing kit.earn.getPosition, or any error,
 * returns `{ position: null }` rather than a fabricated balance — see
 * lib/appKitEarnServer.ts's getEarnPositionForCircleWallet.
 */
export async function POST(req: NextRequest) {
  if (!isAppKitCircleAdapterConfigured()) {
    return NextResponse.json({ position: null }, { status: 200 });
  }

  const body = await req.json().catch(() => null);
  const { vaultAddress, userToken, address } = body ?? {};

  if (!vaultAddress || typeof vaultAddress !== "string") {
    return NextResponse.json({ error: "vaultAddress is required." }, { status: 400 });
  }
  try {
    const wallet = await addressForRead(address, userToken);
    if (!wallet) return NextResponse.json({ position: null });

    const position = await getEarnPositionReadOnly({ address: wallet, vaultAddress });
    return NextResponse.json({ position });
  } catch (err) {
    // A position read failing isn't a user-facing error — just means the
    // Earn panel doesn't show a vault-shares row this time.
    console.error("[earn/position] failed:", err);
    return NextResponse.json({ position: null });
  }
}
