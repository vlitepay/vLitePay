"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { createPublicClient, encodeFunctionData, http, isAddress, pad } from "viem";
import { ARC_CCTP_TOKEN_MESSENGER, CCTP_CHAINS, CIRCLE_WALLET_CHAINS, TOKENS, arcTestnet } from "@/lib/constants";
import { ARC_MESSAGE_TRANSMITTER_V2, CCTP_DOMAIN, cctpFeeFromBps, fetchCctpFeeQuotes, fetchCctpMessageStatus, pickBestFeeQuote } from "@/lib/cctp";
import { erc20AllowanceAbi } from "@/lib/abi/p2pEscrow";
import { messageTransmitterAbi } from "@/lib/abi/messageTransmitter";
import { CCTP_FINALITY_THRESHOLD, FORWARDING_DESTINATION_CALLER, tokenMessengerAbi } from "@/lib/abi/tokenMessenger";
import { sendCallFromChainWallet } from "@/lib/circleChainSend";
import { describeWalletWriteError } from "@/lib/circleErrors";
import { ReceiptRevertedError, ReceiptTimeoutError, waitForReceiptRobust } from "@/lib/waitForReceipt";

/**
 * Inbound CCTP: USDC from one of the four Circle-wallet chains (Base / Ethereum / Arbitrum / Avalanche Sepolia/Fuji) → Arc Testnet
 * (domain 26), minted to the connected wallet. Built on the pieces outbound Send already uses — the CCTP V2 TokenMessenger ABI and
 * address, lib/cctp.ts (domains, Iris fee quotes, Iris message status) and the /api/cctp/relay minter — plus the Circle per-chain
 * wallet + Gas Station path (lib/circleChainSend.ts) for the source-chain approve and burn.
 *
 *   approve (only if needed) → depositForBurn(destinationDomain 26) on the source chain → poll Iris for the SOURCE domain + burn tx →
 *   receiveMessage on Arc (server relayer first, the user's own Arc wallet as the fallback) → mint confirmed.
 *
 * Nothing here touches the Arc → other-chain path.
 */

export type BridgeStep = "approve" | "burn" | "attest" | "mint" | "fee";

export interface BridgeResult {
  chainKey: string;
  chainLabel: string;
  amount: string; // human-readable USDC that landed on Arc (the full minted amount)
  burnTxHash: string;
  burnExplorerUrl: string;
  mintTxHash?: string; // absent when someone else (the relayer / Circle) had already minted it
  /** Set only when the platform-fee transfer after the mint didn't complete — the bridge itself still succeeded. */
  feeNote?: string;
}

interface PendingBridge {
  chainKey: string;
  burnTxHash: string;
  amountUnits: string;
  recipient: string;
  startedAt: number;
  /** Platform fee rate (bps) fixed when the bridge started — the same rate shown in the preview. */
  feeBps: number;
  /** The burn's CCTP fee ceiling; the fallback for "how much minted" if Iris doesn't decode it. */
  maxFee: string;
}

// Same treasury env outbound Send / Other-chains Send use; the platform fee is paid here, on Arc, after the mint.
const TREASURY_ADDRESS = process.env.NEXT_PUBLIC_TREASURY_ADDRESS;

const PENDING_KEY = "vlite-pending-bridge";
const ATTEST_POLL_MS = 4_000;
const ATTEST_TIMEOUT_MS = 6 * 60_000;
const CCTP_MAX_FEE_BPS = 10n; // same conservative fallback ceiling outbound Send uses when Iris has no quote
const MESSAGE_RETRY_MS = 4_000;

export const IRIS_WAIT_MESSAGE =
  "Circle hasn't confirmed the burn yet. Your USDC is safe — tap Retry to check again.";

function readPending(): PendingBridge | null {
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PendingBridge>;
    // Entries saved by an earlier build have no fee fields: resume them with no platform fee rather than guessing one.
    return { ...(p as PendingBridge), feeBps: p.feeBps ?? 0, maxFee: p.maxFee ?? "0" };
  } catch {
    return null;
  }
}
function writePending(p: PendingBridge | null) {
  try {
    if (p) window.localStorage.setItem(PENDING_KEY, JSON.stringify(p));
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // storage unavailable — the in-memory state still drives this session
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function describeBridgeError(err: unknown): string {
  if (err instanceof ReceiptRevertedError) return "Transaction reverted on-chain — nothing was minted.";
  if (err instanceof ReceiptTimeoutError) return err.message;
  return describeWalletWriteError(err, "Couldn't bring USDC to Arc right now.");
}

export function useBringToArc() {
  const { address } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const arcClient = usePublicClient({ chainId: arcTestnet.id });
  const [step, setStep] = useState<BridgeStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BridgeResult | null>(null);
  const [pending, setPending] = useState<PendingBridge | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    setPending(readPending());
    return () => {
      alive.current = false;
    };
  }, []);

  /** Iris (source-domain) → message + attestation. Resolves null on timeout; never loops forever. */
  async function waitForAttestation(sourceDomain: number, burnTxHash: string) {
    const deadline = Date.now() + ATTEST_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const status = await fetchCctpMessageStatus(sourceDomain, burnTxHash);
      if (status.status === "complete" && status.message && status.attestation) {
        return {
          message: status.message as `0x${string}`,
          attestation: status.attestation as `0x${string}`,
          mintedUnits: status.mintedUnits,
        };
      }
      // "pending", "iris_empty" (Circle hasn't indexed the burn yet) and "error" (a blip) all just mean "not yet".
      await sleep(ATTEST_POLL_MS);
    }
    return null;
  }

  /** receiveMessage on Arc. Server relayer first; the user's own Arc wallet if the relayer isn't configured or fails. */
  async function mintOnArc(sourceDomain: number, burnTxHash: string, message: `0x${string}`, attestation: `0x${string}`) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch("/api/cctp/relay", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ burnTxHash, destinationDomain: CCTP_DOMAIN.arc, sourceDomain }),
        });
        const data = await res.json().catch(() => ({}));
        if (data?.status === "minted" && data.destTxHash) return { hash: data.destTxHash as string };
        if (data?.status === "already_minted") return { hash: undefined };
        if (data?.status === "pending" || data?.status === "iris_empty") {
          await sleep(MESSAGE_RETRY_MS);
          continue;
        }
        break; // not_configured / error → fall back to the user's own wallet below
      } catch {
        break;
      }
    }

    if (!arcClient) throw new Error("Arc network client unavailable.");
    try {
      const hash = await writeContractAsync({
        address: ARC_MESSAGE_TRANSMITTER_V2,
        abi: messageTransmitterAbi,
        functionName: "receiveMessage",
        args: [message, attestation],
        chainId: arcTestnet.id,
      });
      await waitForReceiptRobust(arcClient, hash);
      return { hash: hash as string };
    } catch (err) {
      // CCTP reverts once a message has been received — someone (the relayer, Circle) already minted it: that is success.
      const text = err instanceof Error ? `${err.message} ${(err as { shortMessage?: string }).shortMessage ?? ""}` : String(err);
      if (/already.?(used|processed|minted|received)|nonce/i.test(text)) return { hash: undefined };
      throw err;
    }
  }

  /** Everything after the burn is known: attestation → mint → success. Shared by a fresh bridge and a resume. */
  const finish = useCallback(
    async (p: PendingBridge) => {
      const chain = CIRCLE_WALLET_CHAINS.find((c) => c.key === p.chainKey);
      const sourceDomain = CCTP_CHAINS.find((c) => c.key === p.chainKey)?.domain;
      if (!chain || sourceDomain == null) throw new Error("Unsupported source chain.");

      setStep("attest");
      const attested = await waitForAttestation(sourceDomain, p.burnTxHash);
      if (!attested) {
        // Timed out: no spinner, no re-burn — the burn stays saved so Retry just checks again.
        setError(IRIS_WAIT_MESSAGE);
        return null;
      }

      setStep("mint");
      const minted = await mintOnArc(sourceDomain, p.burnTxHash, attested.message, attested.attestation);

      // The mint is done — the bridge is complete and can no longer be resumed or repeated.
      writePending(null);
      if (alive.current) setPending(null);

      // What actually landed: Iris's decoded amount − fee executed, else the burn minus its fee ceiling (a floor, never an over-estimate).
      const burned = BigInt(p.amountUnits);
      const mintedUnits = attested.mintedUnits ? BigInt(attested.mintedUnits) : burned - BigInt(p.maxFee);

      // 0.25%-style platform fee, taken AFTER the mint, on Arc, from the user's own wallet to the treasury. It can never hold back the
      // mint: if it fails, the receipt still shows success with the full minted amount and a note.
      let feeNote: string | undefined;
      const fee = (mintedUnits * BigInt(p.feeBps)) / 10_000n;
      if (fee > 0n && TREASURY_ADDRESS && isAddress(TREASURY_ADDRESS) && arcClient) {
        setStep("fee");
        try {
          const feeHash = await writeContractAsync({
            address: TOKENS.USDC.address as `0x${string}`,
            abi: erc20AllowanceAbi,
            functionName: "transfer",
            args: [TREASURY_ADDRESS as `0x${string}`, fee],
            chainId: arcTestnet.id,
          });
          await waitForReceiptRobust(arcClient, feeHash);
        } catch (feeErr) {
          feeNote = `The service fee didn't complete: ${describeBridgeError(feeErr)}`;
        }
      }

      const out: BridgeResult = {
        chainKey: chain.key,
        chainLabel: chain.label,
        amount: (Number(mintedUnits) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 6 }),
        burnTxHash: p.burnTxHash,
        burnExplorerUrl: `${chain.explorerTxUrl}${p.burnTxHash}`,
        mintTxHash: minted.hash,
        feeNote,
      };
      if (alive.current) setResult(out);
      return out;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arcClient, writeContractAsync]
  );

  /** Fresh bridge: approve (if needed) + depositForBurn on the source chain via the Circle wallet there (Gas Station path), then finish(). */
  async function bridge(args: {
    chainKey: string;
    walletId: string;
    walletAddress: `0x${string}`;
    amountUnits: bigint;
    /** Platform fee rate in bps (same admin-configured rate as outbound Send; 25 = 0.25%). */
    feeBps: number;
  }): Promise<BridgeResult | null> {
    if (!address) {
      setError("Wallet not connected.");
      return null;
    }
    // Same guard as Other-chains Send: no treasury configured → nothing is burned, rather than bridging without being able to take the fee.
    if (args.feeBps > 0 && !(TREASURY_ADDRESS && isAddress(TREASURY_ADDRESS))) {
      setError("The fee address isn't configured, so nothing was sent.");
      return null;
    }
    const chain = CIRCLE_WALLET_CHAINS.find((c) => c.key === args.chainKey);
    const sourceDomain = CCTP_CHAINS.find((c) => c.key === args.chainKey)?.domain;
    if (!chain || sourceDomain == null) {
      setError("Unsupported source chain.");
      return null;
    }

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const sourceClient = createPublicClient({ transport: http(chain.rpcUrl) });
      const amount = args.amountUnits;

      // Fee ceiling: Circle's live quote for this source → Arc pair when Iris has one (preferring the Fast tier, exactly like outbound),
      // otherwise the same fixed fallback outbound uses. The CCTP fee, if any, is taken out of the minted amount.
      const quotes = await fetchCctpFeeQuotes(sourceDomain, CCTP_DOMAIN.arc, false);
      const quote = quotes ? pickBestFeeQuote(quotes) : null;
      // minimumFee is in bps and can be fractional (Base / Arbitrum: 1.3) — cctpFeeFromBps never hands a decimal to BigInt.
      const maxFee = quote ? cctpFeeFromBps(amount, quote.minimumFee) + 1n : (amount * CCTP_MAX_FEE_BPS) / 10_000n;
      const minFinalityThreshold = quote ? quote.finalityThreshold : CCTP_FINALITY_THRESHOLD.FAST;

      // 1) approve — only if the source wallet's allowance for TokenMessengerV2 doesn't already cover the burn.
      const allowance = (await sourceClient.readContract({
        address: chain.usdc,
        abi: erc20AllowanceAbi,
        functionName: "allowance",
        args: [args.walletAddress, ARC_CCTP_TOKEN_MESSENGER],
      })) as bigint;
      if (allowance < amount) {
        setStep("approve");
        await sendCallFromChainWallet({
          walletId: args.walletId,
          to: chain.usdc,
          data: encodeFunctionData({ abi: erc20AllowanceAbi, functionName: "approve", args: [ARC_CCTP_TOKEN_MESSENGER, amount] }),
        });
      }

      // 2) burn on the source chain, destinationDomain = Arc (26), mint to the connected wallet. destinationCaller = bytes32(0): anyone
      //    may deliver the message, so the relayer (or the user's own wallet) can complete it.
      setStep("burn");
      const burnTxHash = await sendCallFromChainWallet({
        walletId: args.walletId,
        to: ARC_CCTP_TOKEN_MESSENGER,
        data: encodeFunctionData({
          abi: tokenMessengerAbi,
          functionName: "depositForBurn",
          args: [amount, CCTP_DOMAIN.arc, pad(address, { size: 32 }), chain.usdc, FORWARDING_DESTINATION_CALLER, maxFee, minFinalityThreshold],
        }),
      });

      // Saved right away so closing the app mid-bridge never strands the burn: the panel offers to resume it.
      const p: PendingBridge = {
        chainKey: chain.key,
        burnTxHash,
        amountUnits: amount.toString(),
        recipient: address,
        startedAt: Date.now(),
        feeBps: args.feeBps,
        maxFee: maxFee.toString(),
      };
      writePending(p);
      if (alive.current) setPending(p);

      return await finish(p);
    } catch (err) {
      setError(describeBridgeError(err));
      return null;
    } finally {
      setStep(null);
      setBusy(false);
    }
  }

  /** Resume (or Retry after a timeout) for a burn that already happened — never burns again. */
  async function resume(): Promise<BridgeResult | null> {
    const p = pending ?? readPending();
    if (!p) return null;
    if (address && p.recipient.toLowerCase() !== address.toLowerCase()) {
      setError("This pending bridge belongs to a different wallet.");
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      return await finish(p);
    } catch (err) {
      setError(describeBridgeError(err));
      return null;
    } finally {
      setStep(null);
      setBusy(false);
    }
  }

  function dismissPending() {
    writePending(null);
    setPending(null);
    setError(null);
  }

  function reset() {
    setResult(null);
    setError(null);
  }

  return { bridge, resume, dismissPending, reset, step, busy, error, result, pending };
}
