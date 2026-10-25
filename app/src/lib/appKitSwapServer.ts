import "server-only";
import { AppKit } from "@circle-fin/app-kit";
import { createCircleUserWalletAdapter } from "@circle-fin/adapter-circle-wallets/ucw/server";
import { createViemAdapterFromProvider } from "@circle-fin/adapter-viem-v2";
import { createPublicClient, http, isAddress, type Transport } from "viem";
import { arcTestnet, TOKENS } from "@/lib/constants";
import { arcRpcUrlServer } from "@/lib/arc-rpc";
import type { AppKitSwapToken } from "@/lib/constants";
import { readTokenUnits } from "@/lib/swapSettlement";
import { looksLikeRpcEndpointError, looksLikeUnsupportedTokenRead } from "@/lib/circleErrors";

/**
 * Server-side App Kit Swap for Circle Digital Wallets (email/Google
 * login) — NOT the developer-controlled `createCircleWalletsAdapter` +
 * entity-secret path (that's for wallets Circle apps fully custody
 * server-side, wrong model for our end users). `createCircleUserWalletAdapter`
 * drives the SAME user-controlled wallet our client already uses via
 * userToken, and needs a live Circle challenge solved through the same
 * SDK PIN/biometric flow Send/P2P already use — see onChallenge below and
 * lib/circleConnector.ts's runCircleSdkChallenge.
 *
 * Adapter does NOT take an encryptionKey — only apiKey + userToken + chain
 * + onChallenge. `from: { adapter, chain }` omits `address`; the adapter
 * resolves the wallet address from the userToken itself.
 */

type CircleAdapterParams = Parameters<typeof createCircleUserWalletAdapter>[0];

let kitSingleton: AppKit | null = null;
function getServerKit(): AppKit {
  if (!kitSingleton) kitSingleton = new AppKit();
  return kitSingleton;
}

const SWAP_SLIPPAGE_BPS = 300;

export function isAppKitCircleAdapterConfigured(): boolean {
  return !!process.env.CIRCLE_API_KEY;
}

/**
 * Wraps a transport so decimals() on Arc USDC answers 6 locally. Arc USDC (0x3600…0000) is an immutable 6-decimals token, so a
 * flaky RPC read of it must not be able to FATAL a deposit ("INPUT_UNSUPPORTED_TOKEN 1006: Failed to read decimals()"). Only
 * that one selector on that one address is answered; every other call goes to the RPC untouched. The token address is unchanged.
 */
function withKnownArcUsdcDecimals(base: Transport): Transport {
  const usdc = TOKENS.USDC.address.toLowerCase();
  const six = `0x${(6).toString(16).padStart(64, "0")}`;
  return (opts) => {
    const inner = base(opts);
    return {
      ...inner,
      request: (async (args: { method: string; params?: any }) => {
        if (args?.method === "eth_call") {
          const call = Array.isArray(args.params) ? args.params[0] : undefined;
          const data = String(call?.data ?? call?.input ?? "").toLowerCase();
          if (String(call?.to ?? "").toLowerCase() === usdc && data.startsWith("0x313ce567")) return six;
        }
        return (inner.request as any)(args);
      }) as any,
    };
  };
}

let decimalsShimInstalled = false;

/**
 * Safety net for a read the adapter may route around getPublicClient: wraps the server's fetch so a JSON-RPC eth_call of
 * decimals() on Arc USDC (0x3600…0000) is answered locally with 6 — Arc USDC's immutable decimals — whichever client or endpoint
 * issued it (single or batched). Every other request, including every other call in a mixed batch, goes through untouched, and
 * the token address is never changed. Installed once, server-side only, by the Circle-wallet adapter builder below.
 */
function installArcUsdcDecimalsShim() {
  if (decimalsShimInstalled || typeof globalThis.fetch !== "function") return;
  decimalsShimInstalled = true;
  const realFetch = globalThis.fetch.bind(globalThis);
  const usdc = TOKENS.USDC.address.toLowerCase();
  const six = `0x${(6).toString(16).padStart(64, "0")}`;
  const answerFor = (rpc: any) => {
    if (rpc?.method !== "eth_call") return null;
    const call = Array.isArray(rpc.params) ? rpc.params[0] : undefined;
    const data = String(call?.data ?? call?.input ?? "").toLowerCase();
    return String(call?.to ?? "").toLowerCase() === usdc && data.startsWith("0x313ce567")
      ? { jsonrpc: "2.0", id: rpc.id, result: six }
      : null;
  };
  const asResponse = (payload: unknown) =>
    new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });

  // The kit/adapter may talk to Arc's PUBLIC RPC hosts (rpc.testnet.arc.network and its partner subdomains, or rpc.testnet.arc.io)
  // instead of the RPC configured here — those are rate-limited and slow from serverless IPs. JSON-RPC calls to them are sent to
  // the configured ARC_RPC_URL instead (and only when that is a different host). The configured URL is never logged.
  const configuredRpc = arcRpcUrlServer();
  let configuredHost = "";
  try {
    configuredHost = new URL(configuredRpc).host;
  } catch {
    // leave empty → no redirect
  }
  const arcPublicHost = /(^|\.)testnet\.arc\.(network|io)$/i;

  globalThis.fetch = (async (input: any, init?: any) => {
    let redirectedFrom = "";
    let rpcMethods = "";
    try {
      const body = init?.body;
      if (configuredHost && typeof body === "string" && body.includes('"jsonrpc"')) {
        const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
        const host = rawUrl ? new URL(rawUrl).host : "";
        if (host && host !== configuredHost && arcPublicHost.test(host)) {
          redirectedFrom = host;
          input = configuredRpc;
        }
        const parsedForLog = JSON.parse(body);
        rpcMethods = (Array.isArray(parsedForLog) ? parsedForLog : [parsedForLog]).map((r: any) => r?.method).join(",");
      }
    } catch {
      // ignore — never let the shim itself break a request
    }
    try {
      const body = init?.body;
      if (typeof body === "string" && body.includes("eth_call") && body.toLowerCase().includes(usdc.slice(2))) {
        const parsed = JSON.parse(body);
        if (Array.isArray(parsed)) {
          const answers = parsed.map(answerFor);
          if (answers.every(Boolean)) return asResponse(answers);
          if (answers.some(Boolean)) {
            const rest = parsed.filter((_, i) => !answers[i]);
            const res = await realFetch(input, { ...init, body: JSON.stringify(rest) });
            const data = await res.json();
            const byId = new Map<unknown, unknown>((Array.isArray(data) ? data : [data]).map((r: any) => [r?.id, r]));
            return asResponse(parsed.map((req, i) => answers[i] ?? byId.get(req?.id)));
          }
        } else {
          const answer = answerFor(parsed);
          if (answer) return asResponse(answer);
        }
      }
    } catch {
      // never let the shim itself break a request — fall through to the real fetch
    }
    if (!rpcMethods) return realFetch(input, init);
    // JSON-RPC traffic: pass through, and log (host + methods + status + time only — never the URL path, which can hold a key)
    // when it fails or is slow, so a failing read can be pinned down from the server logs.
    const started = Date.now();
    try {
      const res = await realFetch(input, init);
      const ms = Date.now() - started;
      if (!res.ok || ms > 8_000) {
        let host = "";
        try {
          host = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url).host;
        } catch {}
        console.warn(`[arc-rpc] ${res.status} in ${ms}ms host=${host}${redirectedFrom ? ` (redirected from ${redirectedFrom})` : ""} methods=${rpcMethods}`);
      }
      return res;
    } catch (err) {
      console.warn(`[arc-rpc] request failed after ${Date.now() - started}ms${redirectedFrom ? ` (redirected from ${redirectedFrom})` : ""} methods=${rpcMethods}: ${err instanceof Error ? err.message : err}`);
      throw err;
    }
  }) as typeof fetch;
}

/**
 * Bounds the part of a Circle-wallet request that happens BEFORE the user is asked to sign (the kit reading chain state): if no
 * signing challenge exists after `ms`, it rejects with a network error instead of leaving the request hanging. Once a challenge
 * has been sent the wait is the user's own PIN time and is left unbounded.
 */
export function withPreSignTimeout<T>(run: () => Promise<T>, signingStarted: () => boolean, ms = 45_000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled || signingStarted()) return;
      settled = true;
      reject(new Error("Network request failed — timed out reading Arc state"));
    }, ms);
    run().then(
      (value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    );
  });
}

const RPC_RETRY_DELAYS_MS = [800, 2000];

/**
 * Re-runs a Swap/Earn call when it fails on an Arc RPC read (RPC_ENDPOINT_ERROR, or a failed decimals() read) — at most twice,
 * short backoff — and only while NO signing challenge has been handed to the user yet. Before that the kit has only read chain
 * state, so a retry can't double-submit; once a challenge exists it never retries.
 */
export async function withRpcRetry<T>(run: () => Promise<T>, signingStarted: () => boolean): Promise<T> {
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

export async function buildCircleUserWalletAdapter(params: {
  userToken: string;
  onChallenge: (challenge: { challengeId: string }) => void;
  /** Circle-wallet Swap execute + Earn: answer Arc USDC's decimals() locally (6) instead of via a failing RPC read. Default off. */
  knownArcUsdcDecimals?: boolean;
}) {
  if (!isAppKitCircleAdapterConfigured()) {
    throw new Error("Circle API key not configured on this environment yet.");
  }
  const base: CircleAdapterParams = {
    apiKey: process.env.CIRCLE_API_KEY as string,
    userToken: params.userToken,
    chain: "Arc_Testnet",
    onChallenge: params.onChallenge,
  };

  // The kit's own on-chain reads (calculateFee, decimals(), allowances) go through this public client. Left alone they
  // use the SDK's built-in Arc endpoint, which is what fails with RPC_ENDPOINT_ERROR — so pin Arc Testnet to the
  // configured RPC (ARC_RPC_URL, default https://rpc.testnet.arc.io), with retries and a timeout. Other chains keep
  // the default transport. Shared by Swap and Earn: both build their Circle-wallet adapter here.
  if (params.knownArcUsdcDecimals) installArcUsdcDecimalsShim();
  const arcRpc = arcRpcUrlServer();
  const getPublicClient = ({ chain }: { chain: any }) =>
    createPublicClient({
      chain,
      transport:
        chain?.id === arcTestnet.id
          ? params.knownArcUsdcDecimals
            ? withKnownArcUsdcDecimals(http(arcRpc, { retryCount: 3, timeout: 15_000 }))
            : http(arcRpc, { retryCount: 3, timeout: 15_000 })
          : http(),
    });

  try {
    return await createCircleUserWalletAdapter({ ...base, getPublicClient } as CircleAdapterParams);
  } catch (err) {
    // If this adapter version doesn't accept a custom public client, Swap/Earn must still work as they did before.
    console.warn("[appKit] adapter rejected getPublicClient; using the SDK's default RPC:", err instanceof Error ? err.message : err);
    return await createCircleUserWalletAdapter(base);
  }
}

// Reads (quotes, positions) use a read-only adapter (see buildReadOnlyAdapter), so the adapter params are not tied to the UCW type.
type CircleUserWalletAdapter = any;

/**
 * Server error text for the NDJSON "error" event: the message, plus Circle's numeric code and the underlying cause when the
 * adapter reports them separately (e.g. an INPUT-fatal whose 1098 lives on `.code`/`.cause`). Lets the client tell an auth
 * failure from a network one; it never leaves the message empty.
 */
export function serverErrorText(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) return fallback;
  const anyErr = err as any;
  const parts = [err.message];
  const code = anyErr.code ?? anyErr.cause?.code;
  if (code !== undefined && code !== null && !err.message.includes(String(code))) parts.push(`(code ${code})`);
  const cause = anyErr.cause;
  if (cause instanceof Error && cause.message && !err.message.includes(cause.message)) parts.push(`— ${cause.message}`);
  return parts.join(" ");
}

/** Destination-token balance on Arc (token units) — used only to confirm a swap that came back without a tx hash. */
export async function readArcTokenBalance(address: string, token: AppKitSwapToken): Promise<number> {
  const client = createPublicClient({ chain: arcTestnet, transport: http(arcRpcUrlServer(), { retryCount: 2, timeout: 10_000 }) });
  return readTokenUnits(client as any, address, token);
}

const walletAddressCache = new Map<string, { address: string; expires: number }>();

/** The user's wallet address from Circle (server API key + userToken). Not a signing path. Cached briefly per token. */
export async function resolveCircleWalletAddress(userToken: string): Promise<string> {
  const hit = walletAddressCache.get(userToken);
  if (hit && hit.expires > Date.now()) return hit.address;

  const res = await fetch("https://api.circle.com/v1/w3s/wallets", {
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${process.env.CIRCLE_API_KEY}`,
      "X-User-Token": userToken,
    },
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(`Circle wallets lookup failed (HTTP ${res.status}): ${payload?.message ?? "no details"}`), {
      code: payload?.code,
    });
  }
  const wallets: Array<{ address?: string }> = payload?.data?.wallets ?? payload?.wallets ?? [];
  const address = wallets.map((w) => w?.address).find((a): a is string => typeof a === "string" && isAddress(a));
  if (!address) throw new Error("No wallet found for this session.");
  if (walletAddressCache.size > 200) walletAddressCache.clear();
  walletAddressCache.set(userToken, { address, expires: Date.now() + 5 * 60_000 });
  return address;
}

/** The address a read is for: the one the client sent if it is well-formed, otherwise resolved from the userToken. */
export async function addressForRead(address: unknown, userToken: unknown): Promise<string | null> {
  if (typeof address === "string" && isAddress(address)) return address;
  if (typeof userToken === "string" && userToken) return resolveCircleWalletAddress(userToken);
  return null;
}

/**
 * Read-only adapter for quotes and positions. It wraps an EIP-1193 provider that answers account/chain queries and forwards
 * everything else to the Arc RPC (ARC_RPC_URL) — and REFUSES every signing/sending method. So a read can never create a Circle
 * challenge or touch the user's userToken; no UCW adapter (and no onChallenge) is involved.
 */
export async function buildReadOnlyAdapter(address: string) {
  const rpc = arcRpcUrlServer();
  const chainIdHex = `0x${arcTestnet.id.toString(16)}`;
  const refused = new Set([
    "eth_sendTransaction",
    "eth_sendRawTransaction",
    "eth_signTransaction",
    "eth_sign",
    "personal_sign",
    "eth_signTypedData",
    "eth_signTypedData_v3",
    "eth_signTypedData_v4",
    "wallet_sendCalls",
  ]);
  let id = 0;
  const provider = {
    async request({ method, params }: { method: string; params?: unknown }) {
      if (method === "eth_accounts" || method === "eth_requestAccounts") return [address];
      if (method === "eth_chainId") return chainIdHex;
      if (method === "net_version") return String(arcTestnet.id);
      if (method === "wallet_switchEthereumChain" || method === "wallet_addEthereumChain") return null;
      if (refused.has(method)) throw new Error(`Read-only provider: ${method} is not available.`);
      const res = await fetch(rpc, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params: params ?? [] }),
        signal: AbortSignal.timeout(15_000),
      });
      const json = await res.json();
      if (json?.error) throw Object.assign(new Error(json.error.message ?? "RPC error"), { code: json.error.code });
      return json?.result;
    },
    on() {},
    removeListener() {},
  };
  const getPublicClient = ({ chain }: { chain: any }) =>
    createPublicClient({
      chain,
      transport: chain?.id === arcTestnet.id ? http(rpc, { retryCount: 3, timeout: 15_000 }) : http(),
    });
  const options: any = { provider, getPublicClient };
  return createViemAdapterFromProvider(options);
}

export async function estimateAppKitSwapForCircleWallet(params: {
  adapter: CircleUserWalletAdapter;
  tokenIn: AppKitSwapToken;
  tokenOut: AppKitSwapToken;
  amountIn: string;
}) {
  const kit = getServerKit();
  return kit.estimateSwap({
    from: { adapter: params.adapter, chain: "Arc_Testnet" },
    tokenIn: params.tokenIn,
    tokenOut: params.tokenOut,
    amountIn: params.amountIn,
    config: {
      apiKey: process.env.CIRCLE_API_KEY,
      slippageBps: SWAP_SLIPPAGE_BPS,
      // Circle User-Controlled Wallets are smart-contract accounts (SCA) —
      // they cannot use a USDC permit signature, so allowance must go
      // through a plain ERC20 approve instead. Only set for this adapter;
      // the WalletConnect/EOA path (lib/appKitSwap.ts) is unaffected.
      allowanceStrategy: "approve",
    },
  });
}

export async function executeAppKitSwapForCircleWallet(params: {
  adapter: CircleUserWalletAdapter;
  tokenIn: AppKitSwapToken;
  tokenOut: AppKitSwapToken;
  amountIn: string;
  stopLimit?: string;
}) {
  const kit = getServerKit();
  return kit.swap({
    from: { adapter: params.adapter, chain: "Arc_Testnet" },
    tokenIn: params.tokenIn,
    tokenOut: params.tokenOut,
    amountIn: params.amountIn,
    config: {
      apiKey: process.env.CIRCLE_API_KEY,
      slippageBps: SWAP_SLIPPAGE_BPS,
      allowanceStrategy: "approve",
      ...(params.stopLimit ? { stopLimit: params.stopLimit } : {}),
    },
  });
}
