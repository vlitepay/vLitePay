import "server-only";
import { AppKit } from "@circle-fin/app-kit";
import { buildCircleUserWalletAdapter, buildReadOnlyAdapter, isAppKitCircleAdapterConfigured, withPreSignTimeout, withRpcRetry } from "@/lib/appKitSwapServer";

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
  const signingStarted = params.signingStarted ?? (() => false);
  // Retries on Arc read failures, all inside one time box: if the kit's reads haven't produced a signing prompt in 45s the request
  // fails with "Network busy" instead of spinning (the user's own PIN time, once a challenge exists, is not counted).
  return withPreSignTimeout(
    () =>
      withRpcRetry(
        () =>
          (kit as any).earn.deposit({
            from: { adapter: params.adapter, chain: EARN_ARC_CHAIN, address: params.address },
            vaultAddress: params.vaultAddress,
            amount: params.amount,
            config: { apiKey: process.env.CIRCLE_API_KEY },
          }),
        signingStarted
      ),
    signingStarted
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
  const signingStarted = params.signingStarted ?? (() => false);
  // Retries on Arc read failures, all inside one time box: if the kit's reads haven't produced a signing prompt in 45s the request
  // fails with "Network busy" instead of spinning (the user's own PIN time, once a challenge exists, is not counted).
  return withPreSignTimeout(
    () =>
      withRpcRetry(
        () =>
          (kit as any).earn.withdraw({
            from: { adapter: params.adapter, chain: EARN_ARC_CHAIN, address: params.address },
            vaultAddress: params.vaultAddress,
            amount: params.amount,
            config: { apiKey: process.env.CIRCLE_API_KEY },
          }),
        signingStarted
      ),
    signingStarted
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
