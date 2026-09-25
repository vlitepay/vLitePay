import "server-only";
import { AppKit } from "@circle-fin/app-kit";
import { buildCircleUserWalletAdapter, isAppKitCircleAdapterConfigured } from "@/lib/appKitSwapServer";

/**
 * Server-side App Kit Earn for Circle Digital Wallets (email/Google
 * login) — same adapter (createCircleUserWalletAdapter) and same
 * CIRCLE_API_KEY as Swap's server route, imported from
 * lib/appKitSwapServer.ts rather than duplicated here. See that file's
 * own doc comment for why this is the one verified adapter path for a
 * Circle user-controlled wallet, and lib/appKitEarn.ts for the
 * WalletConnect/injected client path plus the chain-param and
 * field-shape caveats that apply here too.
 */

export { isAppKitCircleAdapterConfigured, buildCircleUserWalletAdapter };

let kitSingleton: AppKit | null = null;
function getServerKit(): AppKit {
  if (!kitSingleton) kitSingleton = new AppKit();
  return kitSingleton;
}

const EARN_ARC_CHAIN = "Arc_Testnet";

type CircleUserWalletAdapter = Awaited<ReturnType<typeof buildCircleUserWalletAdapter>>;

export async function depositToEarnVaultForCircleWallet(params: {
  adapter: CircleUserWalletAdapter;
  vaultAddress: string;
  amount: string;
}) {
  const kit = getServerKit();
  return (kit as any).earn.deposit({
    from: { adapter: params.adapter, chain: EARN_ARC_CHAIN },
    vaultAddress: params.vaultAddress,
    amount: params.amount,
    config: { apiKey: process.env.CIRCLE_API_KEY },
  });
}

export async function withdrawFromEarnVaultForCircleWallet(params: {
  adapter: CircleUserWalletAdapter;
  vaultAddress: string;
  amount: string;
}) {
  const kit = getServerKit();
  return (kit as any).earn.withdraw({
    from: { adapter: params.adapter, chain: EARN_ARC_CHAIN },
    vaultAddress: params.vaultAddress,
    amount: params.amount,
    config: { apiKey: process.env.CIRCLE_API_KEY },
  });
}

/** Read-only — never requires a signature. onChallenge just logs, same posture as swap/estimate's read. */
export async function getEarnPositionForCircleWallet(params: { adapter: CircleUserWalletAdapter; vaultAddress: string }) {
  const kit = getServerKit();
  if (typeof (kit as any)?.earn?.getPosition !== "function") return null;
  try {
    const position = await (kit as any).earn.getPosition({
      from: { adapter: params.adapter, chain: EARN_ARC_CHAIN },
      vaultAddress: params.vaultAddress,
    });
    return {
      currentBalance: position?.currentBalance,
      shares: position?.shares,
    };
  } catch {
    return null;
  }
}
