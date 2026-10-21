import "server-only";
import { AppKit } from "@circle-fin/app-kit";
import { buildCircleUserWalletAdapter, buildReadOnlyAdapter, isAppKitCircleAdapterConfigured } from "@/lib/appKitSwapServer";
import { looksLikeRpcEndpointError, looksLikeUnsupportedTokenRead } from "@/lib/circleErrors";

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

type CircleUserWalletAdapter = any;

const RPC_RETRY_DELAYS_MS = [800, 2000];

/**
 * Re-runs an Earn call when it fails on an Arc RPC read (RPC_ENDPOINT_ERROR / code 4001, or a failed decimals() read) — at most
 * twice, with a short backoff — and only while NO signing challenge has been handed to the user yet. Before that point the kit
 * has only read chain state, so a retry can't double-submit; once a challenge exists (an approval may be in flight) it never retries.
 */
async function withRpcRetry<T>(run: () => Promise<T>, signingStarted: () => boolean): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      const retryable = looksLikeRpcEndpointError(err) || looksLikeUnsupportedTokenRead(err);
      if (attempt >= RPC_RETRY_DELAYS_MS.length || signingStarted() || !retryable) throw err;
      await new Promise((resolve) => setTimeout(resolve, RPC_RETRY_DELAYS_MS[attempt]));
    }
  }
}

export async function depositToEarnVaultForCircleWallet(params: {
  adapter: CircleUserWalletAdapter;
  vaultAddress: string;
  amount: string;
  address: string;
  /** True once a signing challenge has been sent to the client (see the route's onChallenge). */
  signingStarted?: () => boolean;
}) {
  const kit = getServerKit();
  // Confirmed shape for this path — the SDK rejects allowanceStrategy /
  // to / transferSpeed / quote here ("Invalid earn parameters:
  // Unrecognized key 'allowanceStrategy'"). Unlike Swap, Earn's
  // deposit/withdraw don't take an allowance-strategy config at all;
  // whatever approval this vault needs, App Kit handles internally
  // without our code specifying a strategy. `address` is required
  // alongside `adapter` in `from` — the adapter alone wasn't enough.
  return withRpcRetry(
    () =>
      (kit as any).earn.deposit({
        from: { adapter: params.adapter, chain: EARN_ARC_CHAIN, address: params.address },
        vaultAddress: params.vaultAddress,
        amount: params.amount,
        config: { apiKey: process.env.CIRCLE_API_KEY },
      }),
    params.signingStarted ?? (() => false)
  );
}

export async function withdrawFromEarnVaultForCircleWallet(params: {
  adapter: CircleUserWalletAdapter;
  vaultAddress: string;
  amount: string;
  address: string;
  signingStarted?: () => boolean;
}) {
  const kit = getServerKit();
  return withRpcRetry(
    () =>
      (kit as any).earn.withdraw({
        from: { adapter: params.adapter, chain: EARN_ARC_CHAIN, address: params.address },
        vaultAddress: params.vaultAddress,
        amount: params.amount,
        config: { apiKey: process.env.CIRCLE_API_KEY },
      }),
    params.signingStarted ?? (() => false)
  );
}

/** Position for a wallet address via the read-only adapter — no UCW adapter, no userToken, no signing path. Null on any failure. */
export async function getEarnPositionReadOnly(params: { address: string; vaultAddress: string }) {
  try {
    const adapter = await buildReadOnlyAdapter(params.address);
    return await getEarnPositionForCircleWallet({ adapter, vaultAddress: params.vaultAddress });
  } catch {
    return null;
  }
}

/** Read-only — never requires a signature. Called with the read-only adapter (see getEarnPositionReadOnly). */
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
