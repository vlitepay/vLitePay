# vLitePay roadmap plan

A build-order plan for the remaining ideas. Effort is relative: S is a day or two, M is about a week, L is several weeks or needs an outside provider.

## Recommended order

| # | Feature | Effort | Why this position |
|---|---------|--------|-------------------|
| 1 | Invoices and merchant checkout | L | Biggest new revenue and growth lever. Reuses pay links, receipts, Supabase. |
| 2 | Referral rewards in USDC | M | Cheap growth loop once pay links and onboarding exist. Needs abuse controls. |
| 3 | Rate alerts and auto-trade offers | M | Makes P2P sticky. Pure backend plus notifications, no new custody. |
| 4 | Savings goals | M | Built on Earn. Round-ups add the hook. |
| 5 | Bill payments (electricity, TV) | M | Extends Top Up rails if the provider supports it. Verify first. |
| 6 | Multi-language | M | Best done in one pass, after the UI stops changing weekly. |
| 7 | Virtual or spend card | L | Needs a regulated card-issuing partner. Start the partner talks early, build last. |

Reasoning: items 1 to 4 reuse what you already own (Supabase, Circle wallets, Earn, P2P, notifications). Items 5 and 7 depend on third parties, so their start is gated by API access, not by us.

## 1. Invoices and merchant checkout

**Goal.** A merchant creates an invoice or a "Pay with vLitePay" checkout link. A buyer pays in USDC or EURC on a hosted page. The merchant gets a receipt, and can optionally cash out through P2P.

**What exists.** `/@username` pay pages, the Request sheet, shareable receipt images, the SendWithFee contract, and the notifications system.

**Build.**
- **Invoice record.** A new `invoices` table in Supabase: id, merchant wallet, title, line items, amount, token, optional due date, status (open, paid, expired, cancelled), paid tx hash, payer wallet, created and paid times.
- **Checkout page.** `/i/<id>` shows the merchant, the amount and the line items, then reuses the existing Send review and confirm flow with amount and token locked. No new contract is required for the first version: the payment is a normal send to the merchant, and the invoice is matched by id.
- **Matching a payment to an invoice.** Two options. Simple: the checkout page marks the invoice paid after its own confirmed transaction. Stronger: the existing indexer also watches for the payment and reconciles it, so a payment still counts if the browser closes mid-flow. Recommend simple first, then indexer reconciliation.
- **Merchant side.** An "Invoices" screen under Profile or Move: create, share link and QR, see status, resend, cancel, export.
- **Button and embed.** A "Pay with vLitePay" link and a copyable HTML snippet that opens `/i/<id>`. A webhook for merchants comes later.
- **Receipts.** Reuse the receipt card and share image for both sides.
- **Cash out.** Offer "Sell this balance on P2P" as a shortcut after payment. Do not automate it in version one.

**Risks and decisions.**
- Underpayment, overpayment and wrong token: lock amount and token in the UI, and mark mismatches as "needs review".
- Fees: decide whether invoices use the same send fee as normal sends.
- Spam and fake invoices: show the merchant's username and trust badge on the page, and add a report link.
- Expiry and FX: price in a fixed token amount at first. Local-currency pricing needs a rate lock, so leave it for version two.

**Open questions for you.** Fee on invoices (same as send, or lower?). Can any user create invoices, or only approved merchants? Do you want recurring invoices in version one?

## 2. Referral rewards in USDC

- **Mechanic.** Each user has a code or link. The reward pays out after the invited person completes a qualifying action, for example a first send or first P2P trade above a minimum.
- **Data.** `referrals` table (referrer, invitee, status, qualifying event, payout tx).
- **Payout.** Funded from a treasury wallet. Start with manual or batched payout approval by an admin, then automate.
- **Abuse controls (required).** One reward per invitee, minimum activity threshold, delay before payout, no self-referral by wallet or email, daily cap, admin review queue.
- **UI.** A Refer card in Profile, a share sheet with link and QR, and progress ("2 friends joined").
- **Decision.** Reward size and who pays (both sides or referrer only).

## 3. Rate alerts and auto-trade offers

- **Alerts.** A user sets a pair and a target ("USDC to NGN above 1,600"). A scheduled backend job compares against the reference rate and best open offer, then sends a notification (bell and push).
- **Auto-trade offers.** For merchants: rules such as "keep my offer at best rate minus 0.5%". Start with rate-following on existing offers only. Never auto-accept trades that move funds.
- **Data.** `rate_alerts` table, a cron or scheduled function, and the existing notification path.
- **Risk.** Rate sources can lag or glitch, so debounce and show "last updated". Cap alerts per user.

## 4. Savings goals

- **Mechanic.** A named goal with a target amount and optional date. Money sits in the existing Earn vault. The goal is a label and a progress view, not a new custody layer.
- **Round-ups.** After a send, round up to the next whole unit and move the difference into the goal. This needs a per-send extra transfer, so make it opt-in, capped, and shown in the review step.
- **Data.** `goals` and `goal_contributions` tables, with the vault position as the source of truth for balance.
- **UI.** Goal cards on Home under assets, with a progress ring, plus a create sheet.
- **Risk.** Withdrawals and vault share price changes: show value from the vault, not from a running total.

## 5. Bill payments (electricity, TV)

- **Gate first.** Confirm that the airtime provider you already use offers a utility or bill payment API for your countries, and that it has a sandbox. If yes, this extends Top Up. If not, a second provider is needed.
- **Build.** Biller list, account or meter validation, amount, then the same review and confirm flow as Top Up. Reuse the fee logic, status polling, receipts and refund handling.
- **Risks.** Token delivery for prepaid electricity, refunds on failure, and per-country biller coverage.

## 6. Multi-language

- **Approach.** Add a lightweight i18n layer with message files per language. Start with English plus one or two priority languages (suggest French and Swahili or Hausa based on your markets).
- **Work.** Extract visible strings into keys, format dates, numbers and currency per locale, and handle longer text in tight UI. Marketing page and legal pages are a second pass.
- **Timing.** Do this after the UI settles, because every new screen adds strings.
- **Decision.** Which languages first, and whether legal pages are translated or stay English with a notice.

## 7. Spend card or virtual card

- **Reality check.** Cards need a regulated issuing partner. That means onboarding, KYC for users, a funding model, and per-country rules. It is a business and compliance project more than a coding one.
- **Plan.** Shortlist issuers that support stablecoin funding and your countries, request sandbox access, then decide between a virtual card first (faster) and physical later.
- **Build later.** Card screen, freeze and unfreeze, limits, transactions list, top-up from balance.

## Cross-cutting

- **Money safety.** Every new flow that moves funds uses the review then confirm step.
- **Testing.** Add tests for each new contract or payout path before it goes near real funds.
- **Admin.** Referrals, invoices disputes and payouts need admin views. Extend the existing admin area.
- **Data.** Each feature adds Supabase tables. Write migrations as SQL files in the repo so they are reviewable.
- **Analytics.** Decide on a basic events plan early so growth features can be measured.

## Housekeeping to schedule

- Review the `npm audit` findings before the next production push.
- Set the Gas Station policy in the Circle Console to unlock gasless sends.
- Decide on passkey sign-in after confirming Arc support for passkey wallets.
