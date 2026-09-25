import { NextRequest, NextResponse } from "next/server";
import {
  buildCircleUserWalletAdapter,
  getEarnPositionForCircleWallet,
  isAppKitCircleAdapterConfigured,
} from "@/lib/appKitEarnServer";

/**
 * POST /api/earn/position — Circle Digital Wallets only. WalletConnect/
 * injected wallets read their position entirely client-side
 * (lib/appKitEarn.ts's getEarnPosition). A read should never need a
 * signature — if App Kit unexpectedly requests one here, that's logged
 * rather than silently hanging, same posture as /api/swap/estimate.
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
  const { vaultAddress, userToken } = body ?? {};

  if (!vaultAddress || typeof vaultAddress !== "string") {
    return NextResponse.json({ error: "vaultAddress is required." }, { status: 400 });
  }
  if (!userToken || typeof userToken !== "string") {
    return NextResponse.json(
      { error: "No live Circle session — this route is for Circle Digital Wallets only." },
      { status: 401 }
    );
  }

  try {
    const adapter = await buildCircleUserWalletAdapter({
      userToken,
      onChallenge: ({ challengeId }) => {
        console.error("[earn/position] unexpected signing challenge during a read:", challengeId);
      },
    });

    const position = await getEarnPositionForCircleWallet({ adapter, vaultAddress });
    return NextResponse.json({ position });
  } catch (err) {
    // A position read failing isn't a user-facing error — just means the
    // Earn panel doesn't show a vault-shares row this time.
    console.error("[earn/position] failed:", err);
    return NextResponse.json({ position: null });
  }
}
