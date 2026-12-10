# Multi-chain and gas plan

Status: proposal for review. No code has been changed for this plan.

## 1. Gas: what "paymaster" should mean for vLitePay

Circle offers two different things, and they solve different problems.

| | Gas Station | Circle Paymaster |
| --- | --- | --- |
| Who pays gas | You (billed to a card) | The user, in USDC |
| Works with | Circle Wallets (your users' wallets are already smart contract wallets) | Any ERC-4337 wallet you build yourself |
| Chains that match your app | Arc, Base, Ethereum, Arbitrum, Avalanche (mainnet and testnet) | Base, Ethereum, Arbitrum, Avalanche and others. Not Arc (Arc already uses USDC as gas) |
| Code needed | Almost none: a policy in the Circle Console, plus one env var the app already reads | A bundler and ERC-4337 transaction flow in the app |
| Cost | 5% of the gas fee, billed to you | 10% surcharge, paid by the user |

Recommendation: use Gas Station. It fits the Circle wallets you already create, needs no new transaction plumbing, and gives the "never think about gas" experience on every chain. Circle Paymaster only makes sense later for users who bring their own smart wallet.

Steps (mostly in the Console):
1. Create one Gas Station policy per chain (Arc, Base, Ethereum, Arbitrum, Avalanche).
2. Restrict each policy to your contracts and USDC/EURC: token contracts, P2PEscrow, SendWithFee, UsernameRegistry, the CCTP TokenMessenger.
3. Add limits: per-wallet daily cap, per-transaction cap and a total monthly budget, so a bug or abuse cannot drain the card.
4. Put the sponsored chains in `NEXT_PUBLIC_GAS_STATION_CHAINS`. The app already switches the "Gas is sponsored" note and the warning off that list.
5. Sponsorship does not cover people who connect MetaMask or WalletConnect (plain EOAs). They keep paying their own gas; the UI should say so.

## 2. Make other chains visible

Today other chains live behind "Other chains" and Home shows Arc balances. Proposed:
- **Networks switcher** in the header: a pill with the active network and a sheet listing Arc, Base and the rest, each with its balance and gas status.
- **Home balance** becomes the total across networks, with a per-network breakdown when you tap an asset.
- **Move page**: replace "Other chains" with "Move across networks". It becomes any-to-any (Base to Arc, Arc to Base, and so on), reusing the CCTP flow that already works, with the same Review and Confirm step.
- **Send and pay links**: Send uses the active network by default. Pay links get an optional network (`/@name?chain=base`).
- A "Pay from any network" option on checkout and P2P comes later (see phase 4).

## 3. Running everything on Base (then more chains)

The app is Arc-first in about 46 files: one set of contract addresses, one chain in the wallet config, Arc-only explorer links and an indexer that reads only Arc. The clean way to add Base is to make the chain a parameter, not to copy code.

Foundation (no behavior change for users):
1. A **chain registry**: id, name, RPC, explorer, USDC and EURC addresses, contract addresses, CCTP domain, Circle blockchain code, gas policy. The old constants read from it.
2. A database `chain_id` on offers, trades, merchants, notifications and indexer state.
3. The wallet connector and wagmi config accept more than one chain.
4. Deploy P2PEscrow, SendWithFee and the fee configuration on Base (the Foundry scripts already exist), then repeat per chain.

Hard decisions:
- **Username identity across chains.** A username resolves to an address on one chain. Verify whether a user's Circle wallet address is the same on every chain (the app currently tracks per-chain wallets separately, which suggests it may not be). Options: keep one registry on Arc as the source of truth and store a per-chain address for each username, or deploy a registry per chain. I recommend the first, so a name can never point to two owners.
- **P2P liquidity.** Splitting offers by chain thins the order book. Keep one global list with a clear chain badge on each offer and a chain filter. The escrow lives on the offer's chain, the trade is pinned to it, and the app offers to bring funds over when the buyer or seller has none there. A merchant can later list one offer on several chains.
- **Per-chain treasury and fees.** Fees and airtime payments need a receiving address on each chain, plus reconciliation.
- **Product availability per chain.** Earn vaults, Swap routes and airtime payments may not exist on every chain. Show each feature only where it works.

## 4. Suggested phases

| Phase | Scope | Risk |
| --- | --- | --- |
| 0 | Gas Station policies, chain registry, `chain_id` migration, Base contracts deployed on testnet | Low |
| 1 | Networks switcher, total balance, any-to-any Move across networks, chain-aware pay links | Low to medium |
| 2 | P2P on Base: offers, trades, indexer, chain filter, per-chain admin and disputes | High, needs careful testing |
| 3 | Top up, Earn, Swap and invoices per chain where supported | Medium |
| 4 | Unified balance (Circle Gateway) and "Pay from any network" for P2P and checkout | Medium to high |

## 5. What I need from you
1. Confirm Gas Station (sponsor gas) over Circle Paymaster.
2. Which chain after Base: Ethereum, Arbitrum or Avalanche?
3. Username strategy: one canonical registry on Arc with per-chain addresses (recommended), or a registry per chain.
4. Is the target mainnet or testnet for Base first? The plan above works for both, but mainnet needs an independent contract review.

## 6. Decisions (confirmed)

- Gas: Circle Gas Station. Circle Paymaster is not used.
- Chain order: Arc, then Base Sepolia, then Arbitrum Sepolia, then Avalanche Fuji. Ethereum Sepolia last, since Ethereum gas is the most expensive on mainnet and hurts small P2P trades.
- Usernames: one canonical registry on Arc. Other chains read it. A per-chain address override can be added later if any wallet's address ever differs between chains.
- Networks: testnet first (Base Sepolia). Mainnet only after an independent contract review.

Check before building on the Arc registry for other chains: a username resolves to one address, and Send to another chain already uses that same address. That is only safe while a user's Circle wallet has the same address on every chain. Compare a few test users' addresses across chains and add a guard that blocks a send if the destination address is not known to be controlled by the recipient.

## 7. Circle Gateway

Gateway is possible in this app. Arc is supported (Gateway domain 26, same as the app's CCTP domain), and so are Base, Ethereum, Arbitrum and Avalanche on testnet and mainnet. Smart contract wallets can sign Gateway burn intents (ERC-1271), so your Circle wallets work.

What it gives you: one unified USDC balance across chains and transfers in under 500 ms, with no waiting for source chain finality.

What it costs you:
- Users first deposit USDC into a Gateway Wallet contract on a chain. That balance is separate from the normal wallet balance, so the UI has two numbers to explain.
- Each transfer needs a signed burn intent plus a mint call on the destination chain (your backend or a sponsored wallet can submit the mint).
- It supports fewer assets than CCTP (USDC only, no EURC) and has its own withdrawal rules to review before relying on it.

Recommendation:
- Keep CCTP (what you have) for explicit moves such as Move across networks. It works today, needs no deposit step and also moves EURC where supported.
- Add Gateway later, in phase 4, only for "Pay from any network": instant cross-chain P2P and checkout payments where the buyer holds USDC on a different chain than the escrow. That is where the instant transfer and unified balance pay off.
- Do not make Gateway the default balance model now. It adds a second balance and custody model while you are still testing.
