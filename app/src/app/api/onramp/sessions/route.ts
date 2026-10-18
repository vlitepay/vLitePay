import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { createOnrampServerKit, createSessionRouteHandler } from "@circle-fin/onramp-kit/server";

/**
 * POST /api/onramp/sessions
 * Body: { destinationAddress: string, userToken?: string }
 *
 * Mints a Circle Onramp Kit session (sandbox/test) for the logged-in user's Arc wallet. The browser mounts the hosted
 * widget with the session this route returns (components/transfer/DepositPanel.tsx); funds are delivered to
 * `destinationAddress`. The API key never leaves the server.
 *
 * Auth, by login type:
 *  - Circle email/Google: `userToken` is required. It is checked against Circle (GET /v1/w3s/wallets, same call as
 *    /api/circle/wallets) and `destinationAddress` must be one of that user's wallet addresses.
 *  - WalletConnect/injected: no `userToken`; a well-formed address is accepted. These wallets have no server-verifiable
 *    session in this app, and this route adds no signing/nonce step.
 *
 * Only { appUserId, destinationAddress } is forwarded to the Onramp session handler — nothing else from the request body.
 */

function serverKey(): string | undefined {
  // ONRAMP_API_KEY if set, otherwise the same CIRCLE_API_KEY Swap/Earn already reuse. Must be a sandbox/testnet key.
  return process.env.ONRAMP_API_KEY || process.env.CIRCLE_API_KEY || undefined;
}

type OwnerCheck = "ok" | "unauthorized" | "mismatch" | "error";

async function circleUserOwnsAddress(userToken: string, address: string): Promise<OwnerCheck> {
  try {
    const res = await fetch("https://api.circle.com/v1/w3s/wallets", {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${process.env.CIRCLE_API_KEY}`,
        "X-User-Token": userToken,
      },
    });
    if (res.status === 401 || res.status === 403) return "unauthorized";
    if (!res.ok) return "error";
    const payload = await res.json().catch(() => null);
    const wallets: Array<{ address?: string }> = payload?.data?.wallets ?? payload?.wallets ?? [];
    const target = address.toLowerCase();
    return wallets.some((w) => typeof w?.address === "string" && w.address.toLowerCase() === target) ? "ok" : "mismatch";
  } catch {
    return "error";
  }
}

export async function POST(req: NextRequest) {
  const apiKey = serverKey();
  if (!apiKey) {
    return NextResponse.json({ error: "On-ramp isn't configured on this environment yet." }, { status: 501 });
  }

  const body = await req.json().catch(() => null);
  const destinationAddress: unknown = body?.destinationAddress;
  const userToken: unknown = body?.userToken;

  if (typeof destinationAddress !== "string" || !isAddress(destinationAddress)) {
    return NextResponse.json({ error: "destinationAddress must be a valid wallet address." }, { status: 400 });
  }

  if (userToken !== undefined && userToken !== null && userToken !== "") {
    if (typeof userToken !== "string") {
      return NextResponse.json({ error: "Invalid userToken." }, { status: 400 });
    }
    if (!process.env.CIRCLE_API_KEY) {
      return NextResponse.json({ error: "Circle API key not configured on this environment yet." }, { status: 501 });
    }
    const check = await circleUserOwnsAddress(userToken, destinationAddress);
    if (check === "unauthorized") {
      return NextResponse.json({ error: "Your session is no longer valid. Please sign in again." }, { status: 401 });
    }
    if (check === "mismatch") {
      return NextResponse.json({ error: "destinationAddress doesn't belong to this account." }, { status: 403 });
    }
    if (check === "error") {
      return NextResponse.json({ error: "Couldn't verify your wallet right now. Try again." }, { status: 502 });
    }
  }

  try {
    // referrerDomain lets Circle allow this page to embed the widget (bare hostname, no port). Override with
    // ONRAMP_REFERRER_DOMAIN if the public hostname differs from the Host header.
    const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").split(",")[0].split(":")[0].trim();
    const referrerDomain = process.env.ONRAMP_REFERRER_DOMAIN || host || undefined;

    const server = createOnrampServerKit({ apiKey, ...(referrerDomain ? { referrerDomain } : {}) });
    const handler = createSessionRouteHandler(server, { authorize: async () => true });

    // Auth is done above; forward a minimal, sanitized body so nothing else from the client reaches the handler.
    const forwarded = new Request(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appUserId: destinationAddress.toLowerCase(), destinationAddress }),
    });
    return await handler(forwarded);
  } catch (err) {
    console.error("[onramp/sessions] failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Couldn't start the on-ramp right now. Try again." }, { status: 502 });
  }
}
