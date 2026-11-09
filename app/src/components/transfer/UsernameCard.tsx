"use client";

import { useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { formatUnits, isAddress } from "viem";
import { AtSign, CheckCircle2, XCircle } from "lucide-react";
import { CONTRACTS } from "@/lib/constants";
import { usernameRegistryAbi } from "@/lib/abi/usernameRegistry";
import { useMyUsername, useUsernameActions, useUsernameOf } from "@/hooks/useUsernameRegistry";
import { notify } from "@/lib/notify";

type Mode = "change" | "release" | "transfer" | null;

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const inputClass =
  "flex-1 rounded-xl px-3 py-2 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan";

function shortAddr(addr: string) {
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function UsernameCard() {
  const { address, isConnected } = useAccount();
  const queryClient = useQueryClient();
  const { data: myUsername, refetch } = useMyUsername();
  const { register, release, transfer, clearError, busy, confirming, error } = useUsernameActions();

  const [draft, setDraft] = useState("");

  // Manage-username state (only used once the wallet has a username).
  const [mode, setMode] = useState<Mode>(null);
  const [pending, setPending] = useState<Exclude<Mode, null> | null>(null);
  const [changeDraft, setChangeDraft] = useState("");
  const [recipient, setRecipient] = useState("");
  const [success, setSuccess] = useState<string | null>(null);

  const { data: draftAvailable } = useReadContract({
    address: CONTRACTS.usernameRegistry,
    abi: usernameRegistryAbi,
    functionName: "isAvailable",
    args: [draft],
    query: { enabled: draft.length >= 3 },
  });

  const { data: changeAvailable } = useReadContract({
    address: CONTRACTS.usernameRegistry,
    abi: usernameRegistryAbi,
    functionName: "isAvailable",
    args: [changeDraft],
    query: { enabled: mode === "change" && changeDraft.length >= 3 },
  });

  const { data: registrationFee } = useReadContract({
    address: CONTRACTS.usernameRegistry,
    abi: usernameRegistryAbi,
    functionName: "registrationFee",
    query: { enabled: !!CONTRACTS.usernameRegistry },
  });

  const recipientTrimmed = recipient.trim();
  const recipientValid = isAddress(recipientTrimmed) && recipientTrimmed.toLowerCase() !== ZERO_ADDRESS;
  const recipientIsSelf = recipientValid && !!address && recipientTrimmed.toLowerCase() === address.toLowerCase();
  // If the recipient already owns a username, the contract replaces it — tell the user before they confirm.
  const { data: recipientExisting } = useUsernameOf(
    mode === "transfer" && recipientValid && !recipientIsSelf ? (recipientTrimmed as `0x${string}`) : undefined
  );

  if (!isConnected) return null;

  const hasUsername = !!myUsername;
  const fee = typeof registrationFee === "bigint" ? registrationFee : null;
  const feeLine = fee !== null && fee > 0n ? `${formatUnits(fee, 6)} USDC` : null;

  /** Make every mounted username lookup (header, offer cards, profile…) pick up the change. */
  function refreshUsernameReads() {
    refetch();
    queryClient.invalidateQueries({
      predicate: (q) => {
        const k = q.queryKey as unknown[];
        const fn = (k?.[1] as { functionName?: string } | undefined)?.functionName;
        return k?.[0] === "readContract" && (fn === "reverseResolve" || fn === "resolve" || fn === "isAvailable");
      },
    });
  }

  function openMode(next: Exclude<Mode, null>) {
    clearError();
    setSuccess(null);
    setChangeDraft("");
    setRecipient("");
    setMode(next);
  }

  function closeMode() {
    clearError();
    setMode(null);
  }

  async function handleRegister() {
    if (!draft || !draftAvailable) return;
    const registeredName = draft;
    const hash = await register(draft, (registrationFee as bigint) ?? 1_000_000n);
    if (hash) {
      setDraft("");
      refetch();
      notify({
        category: "username",
        title: "Username registered",
        message: `@${registeredName} is now linked to your wallet — share it instead of your address.`,
        href: "/transfer",
      });
    }
  }

  async function handleChange() {
    if (!changeDraft || !changeAvailable || changeDraft === myUsername) return;
    const newName = changeDraft;
    setPending("change");
    setSuccess(null);
    // registerUsername releases the wallet's previous name itself, then sets the new one.
    const hash = await register(newName, (registrationFee as bigint) ?? 1_000_000n);
    setPending(null);
    if (hash) {
      setMode(null);
      setChangeDraft("");
      refreshUsernameReads();
      setSuccess(`Username changed to @${newName}. Your old name was released.`);
      notify({
        category: "username",
        title: "Username changed",
        message: `You're now @${newName}.`,
        href: "/transfer",
      });
    }
  }

  async function handleRelease() {
    const oldName = myUsername as string;
    setPending("release");
    setSuccess(null);
    const hash = await release();
    setPending(null);
    if (hash) {
      setMode(null);
      refreshUsernameReads();
      setSuccess(`@${oldName} was released. Anyone can claim it now.`);
      notify({
        category: "username",
        title: "Username released",
        message: `@${oldName} is no longer linked to your wallet.`,
        href: "/transfer",
      });
    }
  }

  async function handleTransfer() {
    if (!recipientValid || recipientIsSelf) return;
    const oldName = myUsername as string;
    const to = recipientTrimmed as `0x${string}`;
    setPending("transfer");
    setSuccess(null);
    const hash = await transfer(to);
    setPending(null);
    if (hash) {
      setMode(null);
      setRecipient("");
      refreshUsernameReads();
      setSuccess(`@${oldName} was transferred to ${shortAddr(to)}.`);
      notify({
        category: "username",
        title: "Username transferred",
        message: `@${oldName} now belongs to ${shortAddr(to)}.`,
        href: "/transfer",
      });
    }
  }

  const working = busy;
  const waitLabel = (verb: string) => (confirming ? "Confirming on-chain…" : `${verb}…`);

  return (
    <div className="card-frost p-5 space-y-4">
      <h3 className="font-semibold text-sm flex items-center gap-1.5">
        <AtSign size={15} className="text-vlite-cyan" /> Username
      </h3>

      {success && (
        <p className="text-xs text-success flex items-start gap-1.5">
          <CheckCircle2 size={13} className="mt-px shrink-0" /> {success}
        </p>
      )}

      {hasUsername ? (
        <div className="space-y-3">
          <p className="text-sm">
            You're <span className="font-semibold">@{myUsername}</span> — share it instead of your address.
          </p>

          {mode === null && (
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => openMode("change")} className="btn-vlite-secondary !py-2 !px-3 text-sm">
                Change
              </button>
              <button onClick={() => openMode("release")} className="btn-vlite-secondary !py-2 !px-3 text-sm">
                Release
              </button>
              <button onClick={() => openMode("transfer")} className="btn-vlite-secondary !py-2 !px-3 text-sm">
                Transfer
              </button>
            </div>
          )}

          {mode === "change" && (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">
                Pick a new username. Confirming releases @{myUsername} and registers the new one.
              </p>
              <input
                value={changeDraft}
                onChange={(e) => setChangeDraft(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                placeholder="newname"
                disabled={working}
                className={`${inputClass} w-full`}
              />
              {changeDraft.length >= 3 &&
                (changeDraft === myUsername ? (
                  <p className="text-xs text-danger flex items-center gap-1">
                    <XCircle size={12} /> That's already your username
                  </p>
                ) : (
                  <p className={changeAvailable ? "text-xs text-success flex items-center gap-1" : "text-xs text-danger flex items-center gap-1"}>
                    {changeAvailable ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                    {changeAvailable ? "Available" : "Already taken"}
                  </p>
                ))}
              {feeLine && <p className="text-xs text-ink-muted">Fee: {feeLine}</p>}
              {error && <p className="text-xs text-danger">{error}</p>}
              <div className="flex gap-2">
                <button
                  onClick={handleChange}
                  disabled={!changeDraft || !changeAvailable || changeDraft === myUsername || working}
                  className="btn-vlite-primary !py-2 !px-4 text-sm flex-1"
                >
                  {working && pending === "change" ? waitLabel("Changing") : "Confirm change"}
                </button>
                <button onClick={closeMode} disabled={working} className="btn-vlite-secondary !py-2 !px-4 text-sm">
                  Cancel
                </button>
              </div>
            </div>
          )}

          {mode === "release" && (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">
                Release @{myUsername}? It will no longer point to your wallet and anyone can claim it. People will need your address to
                send you money.
              </p>
              {error && <p className="text-xs text-danger">{error}</p>}
              <div className="flex gap-2">
                <button onClick={handleRelease} disabled={working} className="btn-vlite-primary !py-2 !px-4 text-sm flex-1">
                  {working && pending === "release" ? waitLabel("Releasing") : "Confirm release"}
                </button>
                <button onClick={closeMode} disabled={working} className="btn-vlite-secondary !py-2 !px-4 text-sm">
                  Cancel
                </button>
              </div>
            </div>
          )}

          {mode === "transfer" && (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">
                Transfer @{myUsername} to another wallet. It stops pointing to you and starts pointing to them.
              </p>
              <input
                value={recipient}
                onChange={(e) => setRecipient(e.target.value.trim())}
                placeholder="0x… recipient address"
                disabled={working}
                className={`${inputClass} w-full stat-mono`}
              />
              {recipientTrimmed.length > 0 && !recipientValid && (
                <p className="text-xs text-danger flex items-center gap-1">
                  <XCircle size={12} /> Enter a valid wallet address
                </p>
              )}
              {recipientIsSelf && (
                <p className="text-xs text-danger flex items-center gap-1">
                  <XCircle size={12} /> That's your own address
                </p>
              )}
              {recipientValid && !recipientIsSelf && !!recipientExisting && (
                <p className="text-xs text-ink-muted">
                  This wallet already has @{recipientExisting as string} — it will be replaced by @{myUsername}.
                </p>
              )}
              {error && <p className="text-xs text-danger">{error}</p>}
              <div className="flex gap-2">
                <button
                  onClick={handleTransfer}
                  disabled={!recipientValid || recipientIsSelf || working}
                  className="btn-vlite-primary !py-2 !px-4 text-sm flex-1"
                >
                  {working && pending === "transfer" ? waitLabel("Transferring") : "Confirm transfer"}
                </button>
                <button onClick={closeMode} disabled={working} className="btn-vlite-secondary !py-2 !px-4 text-sm">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-ink-muted">
            Register a username so people can send you money without copying your address.
          </p>
          <div className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
              placeholder="yourname"
              className="flex-1 rounded-xl px-3 py-2 bg-white/50 dark:bg-white/5 border border-white/30 dark:border-white/10 text-sm outline-none focus:ring-2 focus:ring-vlite-cyan"
            />
            <button onClick={handleRegister} disabled={!draft || !draftAvailable || busy} className="btn-vlite-primary !py-2 !px-4 text-sm shrink-0">
              {busy ? "Registering…" : "Register"}
            </button>
          </div>
          {draft.length >= 3 && (
            <p className={draftAvailable ? "text-xs text-success flex items-center gap-1" : "text-xs text-danger flex items-center gap-1"}>
              {draftAvailable ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
              {draftAvailable ? "Available" : "Already taken"}
            </p>
          )}
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
      )}
    </div>
  );
}
