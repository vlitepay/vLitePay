"use client";

import { getCircleSdk } from "./circleSdk";
import { getCircleSession } from "./circleSession";
import { refreshCircleSessionIfStale } from "./circleTokenRefresh";

export interface ChainWalletSummary {
  blockchain: string;
  address: string;
  sameAsArc: boolean;
}

async function currentUserToken(): Promise<{ userToken: string; encryptionKey: string }> {
  // Same pre-flight the signing flow uses: refresh the token first if it's stale. No login, no OTP.
  await refreshCircleSessionIfStale();
  const session = getCircleSession();
  if (!session) throw new Error("Not signed in with a Circle wallet.");
  return { userToken: session.userToken, encryptionKey: session.encryptionKey };
}

/** Read-only: this user's Circle wallets and whether each shares the Arc address. */
export async function listCircleChainWallets(): Promise<ChainWalletSummary[]> {
  const { userToken } = await currentUserToken();
  const res = await fetch("/api/circle/wallets", { headers: { "x-user-token": userToken } });
  if (!res.ok) throw new Error("Could not load your Circle wallets.");
  const { wallets } = await res.json();
  const arc = (wallets as any[]).find((w) => w?.blockchain === "ARC-TESTNET");
  return (wallets as any[]).map((w) => ({
    blockchain: w.blockchain,
    address: w.address,
    sameAsArc: !!arc && String(w.address).toLowerCase() === String(arc.address).toLowerCase(),
  }));
}

/**
 * One-time upgrade for an existing user: asks the server to add whichever of BASE-SEPOLIA / ETH-SEPOLIA / ARB-SEPOLIA /
 * AVAX-FUJI are missing (SCA, same user token), then executes Circle's create-wallet challenge. Does NOT touch login or
 * the session. Circle may show its own confirmation prompt for the challenge — that prompt is Circle's, not a re-run of PIN setup.
 */
export async function addCircleChainWallets(): Promise<{ status: "already" | "created"; wallets: ChainWalletSummary[] }> {
  const { userToken, encryptionKey } = await currentUserToken();

  const res = await fetch("/api/circle/wallets/add-chains", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userToken }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message || body?.error || "Could not add chain wallets.");

  if (body.status === "already") return { status: "already", wallets: body.wallets };

  const sdk = getCircleSdk();
  sdk.setAuthentication({ userToken, encryptionKey });
  await new Promise<void>((resolve, reject) => {
    sdk.execute(body.challengeId, (error: any) => {
      if (error) {
        reject(new Error(error?.message || "Adding the chain wallets was cancelled or failed"));
        return;
      }
      resolve();
    });
  });

  // Give Circle a moment to index the new wallets before reading them back.
  await new Promise((r) => setTimeout(r, 2000));
  return { status: "created", wallets: await listCircleChainWallets() };
}

/**
 * Makes the two helpers callable from the browser console on the Profile page:
 *   await vlitepayChainWallets.check()   // read-only: lists wallets + sameAsArc
 *   await vlitepayChainWallets.add()     // one-time add for an existing user
 */
export function registerCircleChainTools() {
  if (typeof window === "undefined") return;
  (window as any).vlitepayChainWallets = { check: listCircleChainWallets, add: addCircleChainWallets };
}
