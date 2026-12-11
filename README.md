<div align="center">

<img src="app/public/brand/vlitepay-mark.png" alt="vLitePay" width="96" height="96" />

# vLitePay

**Your money. Local rails. One wallet.**

Send stablecoins by username, trade P2P for local cash in escrow, top up airtime and data, and move USDC across chains. All from one non-custodial wallet on Arc.

[Live app](https://vlitepay.com) · [Report an issue](https://github.com/vlitepay/vLitePay/issues) · [Terms](https://vlitepay.com/terms) · [Privacy](https://vlitepay.com/privacy)

![Network](https://img.shields.io/badge/network-Arc,Base,Arb,Ethereum,Avalanche%20Testnet-6366F1)
![Frontend](https://img.shields.io/badge/frontend-Next.js%2015-0B0E1A)
![Contracts](https://img.shields.io/badge/contracts-Solidity%20%7C%20Foundry-7C3AED)
![Assets](https://img.shields.io/badge/assets-USDC%20%7C%20EURC%20%7C%20cirBTC-22D3EE)

</div>

---

## Contents

1. [What is vLitePay](#what-is-vlitepay)
2. [Features](#features)
3. [How it works](#how-it-works)
4. [Tech stack](#tech-stack)
5. [Project structure](#project-structure)
6. [Arc Testnet reference](#arc-testnet-reference)
7. [Getting started](#getting-started)
8. [Environment variables](#environment-variables)
9. [Smart contracts](#smart-contracts)
10. [Deployment](#deployment)
11. [Testing and checks](#testing-and-checks)
12. [Security notes](#security-notes)
13. [Known limitations](#known-limitations)
14. [Roadmap](#roadmap)

---

## What is vLitePay

vLitePay is a mobile-first payments app built on **Arc**, Circle's stablecoin-native chain where USDC is the gas token. People sign in with email, Google or a wallet, and get a wallet they control. From there they can pay anyone by `@username`, cash in and out through local P2P merchants, buy airtime and data, and bridge USDC to other chains.

It is a technology platform, not a bank. Funds sit in the user's own wallet on public stablecoin rails.

## Features

### Wallet and sign-in
- Sign in with **email**, **Google** (Circle Programmable Wallets) or **WalletConnect / injected wallets**.
- Wallets on Arc plus Base Sepolia, Ethereum Sepolia, Arbitrum Sepolia and Avalanche Fuji for cross-chain use.
- Light and dark themes, a guided first-run tour, and a one-time security reminder after login.

### Home
- A single balance hero in your preferred display currency (NGN, KES, PHP, GHS, EUR, USD and more), with a hide-balance toggle.
- Quick actions: **Add funds, Send, Request, Swap, Cash out**.
- **Send again** contacts, your assets, recent activity, and a live P2P trade headline that expands into a full list.

### Send, request and pay links
- Send USDC, EURC or cirBTC by **username or address**, with QR scanning.
- Two-step send: fill in the form, then **review** before confirming. Success screen with animation.
- **Pay links** at `/@username`, with optional amount, token and note. Share as a link or QR code.
- **Share receipt** as a branded image (dark or light) that can be saved or shared.
- Cross-chain USDC sends and "send to Arc" through Circle CCTP.

### P2P marketplace
- Buy or sell stablecoins for local currency against merchant offers, with escrow on Arc.
- Escrow lifecycle: lock, mark fiat sent, release, cancel or dispute. Live countdown timer.
- In-trade chat with payment proof uploads, disputes with evidence, and 1 to 5 star ratings.
- **Trust badges** ("Top rated", "Trusted") and a "Trusted merchants only" filter.
- **MyShop** for merchants: apply, post offers, pause or resume, and see per-offer stats.
- Maker and taker fees that are shown before a trade is accepted and fixed once it locks.

### Money tools
- **Swap** between USDC, EURC and cirBTC with Circle App Kit.
- **Earn** idle USDC or EURC in yield vaults (App Kit Earn).
- **Buy with card or bank** through Circle Onramp (sandbox).
- **Top Up** airtime and data in many countries through Reloadly, paid in USDC or EURC.

### Platform
- **Admin** area for owners and arbiters: merchant approvals, dispute review, protocol settings, stats and a Home promo.
- In-app notifications with optional browser push, FAQ and support pages, and a public marketing site.

## How it works

```mermaid
flowchart LR
  U[User] --> A[Next.js app]
  A -->|wagmi / viem| C[(Arc contracts)]
  A -->|Circle SDKs| W[Circle wallets, App Kit, CCTP]
  A -->|API routes| S[(Supabase)]
  A -->|HTTP| B[Express backend]
  B --> R[Reloadly top-ups]
  B --> V[Receipt OCR]
  C --- E[P2PEscrow]
  C --- N[UsernameRegistry]
  C --- F[SendWithFee]
```

1. **Identity.** A username in `UsernameRegistry` maps to a wallet address, so people pay `@ada` instead of a long address.
2. **Payments.** Same-chain sends use `SendWithFee` so the amount and fee move in one transaction. Cross-chain sends go through CCTP.
3. **P2P trades.** `P2PEscrow` holds the crypto while the buyer pays fiat off-platform. The seller releases, or an arbiter resolves a dispute.
4. **Profiles and chat.** Avatars, bios, offers metadata, chat and the promo live in Supabase. On-chain data stays the source of truth for balances and trades.
5. **Top-ups.** The backend checks the on-chain payment, then calls Reloadly and tracks the result through webhooks.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15 (App Router), React 18, TypeScript, Tailwind CSS, Zustand, Framer Motion |
| Wallet and chain | wagmi, viem, WalletConnect, Circle Programmable Wallets, Circle App Kit, CCTP |
| Contracts | Solidity 0.8.24, Foundry, OpenZeppelin |
| Backend | Node.js, Express, Reloadly, Google Cloud Vision (optional) |
| Data | Supabase (Postgres and storage) |
| Network | Arc Testnet, chain ID `5042002`, USDC as gas |

## Project structure

```text
vLitePay/
├── app/                  Next.js frontend and API routes
│   ├── public/           Brand, token, chain and marketing images
│   └── src/
│       ├── app/          Pages: home, transfer, p2p, topup, profile, support, admin, pay, marketing
│       ├── components/   UI by feature: transfer, p2p, profile, auth, admin, merchant
│       ├── hooks/        On-chain and data hooks
│       ├── lib/          Chains, constants, Circle, CCTP, Supabase, helpers
│       └── store/        Zustand stores
├── backend/              Express service: Reloadly top-ups, uploads, receipt OCR, notifications
└── contracts/            Foundry project: contracts, deploy scripts, tests
```

## Arc Testnet reference

| Item | Value |
| --- | --- |
| Chain ID | `5042002` |
| RPC | `https://rpc.testnet.arc.io` |
| Explorer | [testnet.arcscan.app](https://testnet.arcscan.app) |
| Gas token | USDC |
| Faucet | [faucet.circle.com](https://faucet.circle.com) (choose Arc Testnet) |

### Deployed addresses

| Contract or token | Address |
| --- | --- |
| UsernameRegistry | `0x61941A73385F249A0eD496b8F62057f602beCb21` |
| P2PEscrow | `0xb25F3F073Be7889da5ad797F923893e0F4196526` |
| USDC | `0x3600000000000000000000000000000000000000` |
| EURC | `0x89B50855Aa3bE2F677cD6303Cec089B5F319D72a` |
| cirBTC | `0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF` |

## Getting started

### Prerequisites

- Node.js 20 or newer and npm
- [Foundry](https://book.getfoundry.sh/getting-started/installation) for the contracts
- Accounts or keys for the services you want to enable: Circle, WalletConnect, Supabase, Reloadly (all optional for a first look)

### 1. Clone

```bash
git clone https://github.com/vlitepay/vLitePay.git
cd vLitePay
```

### 2. Frontend

```bash
cd app
npm install
cp .env.example .env.local   # then fill in the values you need
npm run dev
```

Open <http://localhost:3000>.

### 3. Backend (needed for Top Up, uploads and receipt analysis)

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

The service listens on the `PORT` you set and answers `GET /health`. Point the app at it with `NEXT_PUBLIC_BACKEND_URL`.

### 4. Contracts (only if you are changing or redeploying them)

```bash
cd contracts
forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts
cp .env.example .env
forge build
forge test -vvv
```

## Environment variables

Each folder ships an `.env.example` with comments. Never commit real values. Anything prefixed `NEXT_PUBLIC_` is visible in the browser, so keep secrets out of those.

### App (`app/.env.local`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_ARC_RPC_URL`, `ARC_RPC_URL` | Arc RPC for the browser and for server routes (use the same value) |
| `NEXT_PUBLIC_USERNAME_REGISTRY_ADDRESS`, `NEXT_PUBLIC_P2P_ESCROW_ADDRESS` | Deployed contract addresses |
| `NEXT_PUBLIC_SEND_WITH_FEE_ADDRESS` | Optional. Enables the single-transaction send with fee |
| `NEXT_PUBLIC_TREASURY_ADDRESS` | Receives the send fee on added chains |
| `NEXT_PUBLIC_APP_URL` | Optional. Public origin of the app, used for pay links and link previews (defaults to `https://app.vlitepay.com`) |
| `NEXT_PUBLIC_SITE_URL` | Optional. Public origin of the marketing site, used for its link previews (defaults to `https://vlitepay.com`) |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` | WalletConnect project |
| `NEXT_PUBLIC_CIRCLE_APP_ID`, `CIRCLE_API_KEY` | Circle Programmable Wallets, swap, earn and onramp (server key stays private) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_REDIRECT_URI` | Google sign-in through Circle |
| `NEXT_PUBLIC_BACKEND_URL` | URL of the Express backend |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Supabase client and server access |
| `INDEXER_SYNC_SECRET`, `INDEXER_FROM_BLOCK` | Optional guard and start block for the manual indexer |
| `ONRAMP_API_KEY`, `ONRAMP_REFERRER_DOMAIN` | Optional Circle Onramp overrides |
| `NEXT_PUBLIC_GAS_STATION_CHAINS` | Circle codes that have a Gas Station policy |
| `NEXT_PUBLIC_IRIS_API_URL`, `CCTP_RELAYER_PRIVATE_KEY`, `*_RPC_URL`, `*_MESSAGE_TRANSMITTER_ADDRESS` | Optional CCTP fallback relay settings |
| `NEXT_PUBLIC_*_SEPOLIA_RPC_URL`, `NEXT_PUBLIC_AVAX_FUJI_RPC_URL` | Optional RPC overrides for added chains |

### Backend (`backend/.env`)

| Variable | Purpose |
| --- | --- |
| `PORT`, `CORS_ORIGIN` | Server port and allowed origin |
| `ARC_RPC_URL`, `ARC_CHAIN_ID`, `P2P_ESCROW_ADDRESS`, `TREASURY_ADDRESS` | Verifies top-up payments on-chain and finds the payout address |
| `RELOADLY_CLIENT_ID`, `RELOADLY_CLIENT_SECRET`, `RELOADLY_AUDIENCE`, `RELOADLY_BASE_URL`, `RELOADLY_AUTH_URL`, `RELOADLY_WEBHOOK_SECRET` | Reloadly sandbox credentials and webhook verification |
| `GOOGLE_CLOUD_VISION_API_KEY` | Optional. Powers the dispute receipt analyzer |
| `UPLOAD_DIR` | Where uploads are stored locally |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `SENDGRID_API_KEY`, `EMAIL_FROM` | Optional email notifications |

### Contracts (`contracts/.env`)

| Variable | Purpose |
| --- | --- |
| `PRIVATE_KEY` | Deployer key. Use a throwaway key on testnet |
| `ARC_TESTNET_RPC_URL`, `ARCSCAN_API_KEY` | RPC and explorer verification |
| `TREASURY_ADDRESS` | Optional fee recipient, defaults to the deployer |

## Smart contracts

| Contract | What it does |
| --- | --- |
| `UsernameRegistry` | Registers, changes, releases and transfers `@usernames`, and resolves them both ways |
| `P2PEscrow` | Offers, escrowed trades, disputes, ratings, supported tokens and fiat pairs, and protocol fees |
| `SendWithFee` | Moves the amount and the fee in one atomic transaction |

**P2P fees.** A maker fee (default 1 percent) is charged to whoever deposits crypto into escrow and is added on top of the trade amount. A taker fee (default 0 percent) can be set by the owner and is taken from the buyer's payout. Both are fixed when a trade locks, survive dispute resolution, and a cancelled trade refunds the depositor in full, fee included.

### Deploy

```bash
cd contracts
source .env
forge script script/Deploy.s.sol:Deploy --rpc-url arc_testnet --broadcast --verify -vvvv

# Optional: single-transaction send with fee
forge script script/DeploySendWithFee.s.sol:DeploySendWithFee --rpc-url arc_testnet --broadcast --verify -vvvv
```

`Deploy` sets up both core contracts, enables USDC, EURC and cirBTC, seeds fiat pairs (NGN, PHP, EUR, USD, KES, GHS) and registers CCTP destination domains. Copy the printed addresses into `app/.env.local`.

## Deployment

- **Frontend.** Deploy the `app` folder to Vercel (set the root directory to `app`) and add the environment variables above. The marketing site is served on `vlitepay.com` and the app on `app.vlitepay.com`.
- **Backend.** Run `npm run build` then `npm run start` on any Node host, with a persistent disk or a storage service for uploads.
- **Contracts.** Deploy with Foundry as shown above and update the addresses in the app.

## Testing and checks

```bash
# Contracts: 15 tests across P2PEscrow and SendWithFee
cd contracts && forge test

# Frontend type check
cd app && npx tsc --noEmit

# Frontend production build
cd app && npm run build
```

## Security notes

- vLitePay never holds user keys. Circle manages email and Google wallets, and external wallets sign in the browser.
- Keep `CIRCLE_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CCTP_RELAYER_PRIVATE_KEY`, `RELOADLY_*` secrets and any deployer key out of git and out of `NEXT_PUBLIC_` variables.
- Turn on 2FA for the email you sign in with. Access to an email wallet depends on that login.
- Contracts have not been independently audited. Get an audit before any mainnet use.
- Users and merchants are responsible for their own KYC and AML duties in fiat flows.

## Known limitations

- Everything runs on **Arc Testnet**. Balances have no real value.
- Buy with card uses Circle's sandbox, and Top Up uses Reloadly's sandbox.
- The receipt analyzer is advisory only and needs a Google Cloud Vision key.
- Merchant email notifications are still in progress.
- Gas sponsorship depends on a Gas Station policy configured in the Circle Console.

## Roadmap

- Invoices and a hosted merchant checkout
- Split bills, groups and recurring sends
- Passkey sign-in and fully gasless sends
- Verified-fast merchants with release-time tracking
- Local-currency-first amounts, onboarding and PWA install
- Savings goals, bill payments beyond airtime, referral rewards and multi-language support

---

<div align="center">

Made for people who think in local currency and want to move money like it is text.

**[vlitepay.com](https://vlitepay.com)**

</div>
