import { NextRequest, NextResponse } from "next/server";
import { CIRCLE_ADDED_BLOCKCHAINS } from "@/lib/constants";

/**
 * POST /api/circle/wallets/add-chains
 * Body: { userToken: string }
 *
 * For users who were created before the multi-chain wallet: adds the four
 * extra chains (BASE-SEPOLIA, ETH-SEPOLIA, ARB-SEPOLIA, AVAX-FUJI) to the
 * EXISTING Circle user, as SCA wallets, using the same user token — no
 * login and no OTP are re-run. Only chains the user doesn't already have
 * are requested, so calling it twice is safe.
 *
 * Responses:
 *   { status: "already", wallets }                — nothing missing; nothing created
 *   { status: "challenge", challengeId, missing, wallets } — Circle's create-wallet challenge; the client executes it
 *                                                    (lib/circleAddChains.ts) to actually create the wallets
 * `wallets` is a safe summary: { blockchain, address, sameAsArc } per wallet, which is also how you confirm the new
 * wallets share the Arc address.
 *
 * Circle API: GET /v1/w3s/wallets, POST /v1/w3s/user/wallets
 */
export async function POST(req: NextRequest) {
  const { userToken } = await req.json().catch(() => ({}));
  if (!userToken) {
    return NextResponse.json({ error: "userToken required" }, { status: 400 });
  }
  if (!process.env.CIRCLE_API_KEY) {
    return NextResponse.json({ error: "Circle API key not configured on this environment yet" }, { status: 501 });
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: "application/json",
    Authorization: `Bearer ${process.env.CIRCLE_API_KEY}`,
    "X-User-Token": userToken as string,
  };

  try {
    const listRes = await fetch("https://api.circle.com/v1/w3s/wallets", { method: "GET", headers });
    const listPayload = await listRes.json().catch(() => null);
    if (!listRes.ok) {
      return NextResponse.json(listPayload ?? { error: "Circle rejected the wallets request" }, { status: listRes.status });
    }

    const wallets: any[] = listPayload?.data?.wallets ?? listPayload?.wallets ?? [];
    const arc = wallets.find((w) => w?.blockchain === "ARC-TESTNET");
    if (!arc?.address) {
      return NextResponse.json({ error: "No ARC-TESTNET wallet found for this user" }, { status: 404 });
    }

    const summary = wallets.map((w) => ({
      blockchain: w?.blockchain as string,
      address: w?.address as string,
      sameAsArc: typeof w?.address === "string" && w.address.toLowerCase() === String(arc.address).toLowerCase(),
    }));

    const have = new Set(wallets.map((w) => w?.blockchain));
    const missing = CIRCLE_ADDED_BLOCKCHAINS.filter((b) => !have.has(b));
    if (missing.length === 0) {
      return NextResponse.json({ status: "already", wallets: summary });
    }

    const createRes = await fetch("https://api.circle.com/v1/w3s/user/wallets", {
      method: "POST",
      headers,
      body: JSON.stringify({
        idempotencyKey: crypto.randomUUID(),
        accountType: "SCA",
        blockchains: missing,
      }),
    });
    const createPayload = await createRes.json().catch(() => null);
    if (!createRes.ok) {
      return NextResponse.json(createPayload ?? { error: "Circle rejected the create-wallet request" }, {
        status: createRes.status,
      });
    }

    const { challengeId } = createPayload?.data ?? createPayload ?? {};
    if (!challengeId) {
      return NextResponse.json({ error: "Unexpected response from Circle" }, { status: 502 });
    }

    return NextResponse.json({ status: "challenge", challengeId, missing, wallets: summary });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "Could not reach Circle" }, { status: 502 });
  }
}
