# PassVouch execution blueprint (`passvouch.com` / `passvouch.app`)

## 1. Product vision

I designed **PassVouch** for two fans who agree on the price of a ticket in a group chat. The buyer and the seller use a single escrow link shared on Reddit, X, Discord or in a private chat. My goal was to let the seller create that link in one click and transfer the ticket through Ticketmaster or AXS.

[Public staging](https://passvouch.kapui.me) lets each person create an account and try a sale on Base Sepolia with sample emails and TestUSD. The Worker holds the test wallet keys. A server checks the DKIM signature and signs an attestation. Real ticket transfers, production zero-knowledge proofs and mainnet payments remain outside the demo.

- **Fees and fraud.** I proposed charging the seller about 1% of the ticket price on a completed sale. I used 25%–35% for StubHub and SeatGeek as a planning estimate. Actual fees vary, so that comparison cannot guarantee savings. Escrow can reduce the risk of a scam, but it cannot eliminate fraud.
- **Audience.** Whether fans buy tickets to festivals, concerts or sporting events, show every amount in dollars. Fans who have never used cryptocurrency should be able to finish without installing MetaMask, managing a seed phrase or paying network fees.
- **Domains.** Cloudflare Registrar showed `passvouch.com` and `passvouch.app` as available when I drafted the plan. Availability can change. Do not register a domain name without explicit user approval.

## 2. Proposed transfer and settlement protocol

Ticketmaster's `"Transfer Accepted"` email to the seller may mask the email address of the recipient and omit the section, row and seat. Forwarding can break the DKIM signature if it changes signed content. I proposed a **two-sided optimistic zkEmail protocol** in which each party can submit evidence from their own mailbox. The contract applies the settlement rules without scraping provider sites or asking a person to decide a dispute.

### 2.1 Check the listing

- The seller uses Google or Apple to sign in through `better-auth`. PassVouch sets up an embedded smart wallet on Base without prompting the user.
- The seller authorizes a one-click, narrowly scoped, read-only Gmail check or supplies an original `.eml` from Outlook or Apple Mail. The proposed `@zk-email/sdk` proof would verify the DKIM signature on the Ticketmaster or AXS receipt and extract the **event name, date, section, row and seat**. I proposed a **nullifier hash** to stop the seller from listing the same ticket twice on PassVouch. A genuine receipt records a purchase but cannot prove the seller still owns the ticket.
- PassVouch generates a link to the deal at `passvouch.com/t/<nanoid>`. The **Verified Pass** card shows what the receipt confirms and estimates savings against StubHub using the fee assumptions above.

### 2.2 Hold the payment

- After following the link, the buyer signs in with Google or Apple and enters the exact email address on their Ticketmaster or AXS account. The buyer funds the full price in dollars. The prototype uses a test-dollar faucet on Base Sepolia. For production, evaluate Coinbase Onramp, bank transfers and Peer Cash against the requirement that payments cannot be reversed by chargeback. **Never accept raw credit card payments.**
- In production, a smart contract on Base would hold the USDC payment in non-custodial escrow. Under the standard timers, the seller has two hours to mark the transfer sent. The buyer then has four hours to inspect and accept it.

### 2.3 Transfer the ticket

The seller uses the official Ticketmaster or AXS app to send the ticket to the email address the buyer supplied. PassVouch leaves the transfer to the provider, so it needs no scraping or automated access through bot checks.

### 2.4 Check the seat before accepting

- The plan assumes Ticketmaster's transfer email identifies the event and a specific seat by section, row and seat number before the buyer accepts. Confirm which fields appear in real provider emails before relying on them.
- The user interface must show the event and a checklist with the instruction *"Verify Section X, Row Y, Seat Z inside Ticketmaster BEFORE tapping Accept"*. If the details differ, the buyer should decline. If no valid claim intervenes, the keeper submits the refund after the applicable deadline and settlement grace period.

### 2.5 Release payment or challenge a claim

- **Buyer confirmation.** When the buyer taps **"Got my pass"**, the money is released to the seller immediately on confirmation of the transaction. The contract deducts the proposed 1% fee from the seller's USDC payout.
- **Seller claim.** If the buyer accepts in Ticketmaster and stops responding, the seller can choose **"Claim Payout"**. The proposed zkEmail proof uses the seller's DKIM-signed `"Transfer Accepted"` message. In the original plan, the event must match, the time of signing must follow the payment lock and the nullifier must be unused. The [frozen specification](contracts/src/PassVouchEscrow.sol) also checks the recipient hint and allows for clock skew. A valid claim opens a **15-minute challenge window** under standard timers. The demo profile uses one minute. If nobody challenges the claim, the keeper submits the payout transaction once the window closes.
- **Wrong seat.** During the challenge window, a buyer who accepted the wrong ticket can submit a zkEmail proof from their own signed Ticketmaster acceptance email. It must identify a specific seat by section, row and seat number. It must also pass the [dispute checks](contracts/src/PassVouchEscrow.sol). For a single seat, `proved_seat != agreed_seat` establishes a mismatch. A successful dispute refunds the full price to the buyer. The mismatch alone cannot establish intent, and the refund cannot return an accepted ticket.

## 3. Required stack for the original plan

Before editing the source code or project files, load `standard-app-stack`, `standard-project-setup`, `standard-cloudflare` and `standard-ui-craft-recipes`.

- **Design.** Use the **Doop** MCP tools `create_canvas`, `create_tokens`, `create_frame` and `get_frame_screenshot` for design tokens and mobile and desktop screens. Get visual approval before building the user interface.
- **Web application.** Run **TanStack Start** on **Cloudflare Workers** with SST/Wrangler and **React Compiler**. On the client side, use **Base UI** (`@base-ui/react`, shadcn `base-*` style) and shadcn `cn` (`createCn`). Never use Radix, `clsx` or `tailwind-merge`. Use Tailwind CSS with `tailwindcss-safe-area`, **TanStack Query, DB, Form and Hotkeys**, `sileo` toasts and `nuqs` for URL parameters. Meet both budgets (cached navigation `<100 ms`, INP `<200 ms`).
- **Server and database.** Use **oRPC** with strict `typia` or `zod` schemas and `better-auth` for sign-in. Define the database schema in **Drizzle ORM** for Cloudflare D1 or Postgres. Use `createdAt`, `updatedAt`, `deletedAt`, timestamps instead of booleans for state, 21-character `nanoid` IDs and explicit foreign key actions (cascade, restrict or set null). Use SSE so clients receive automatic updates when a deal changes.
- **Tooling.** Use Bun, `oxlint --type-aware` for code quality analysis, `oxfmt` for formatting and `tsgo --noEmit` for type checks. Never use `tsc`.
- **Network.** Use Base Sepolia for testing and experimentation at $0 in real funds. I budgeted about $0.002 per transaction for production on Base Mainnet. Use USDC only in production and issue no custom token.
- **Wallet and fees.** The original plan pairs Privy or Coinbase Smart Wallet with Google or Apple passkeys. Coinbase CDP Paymaster covers the transaction fee so users need no ETH.
- **Contracts.** Use `Foundry` for a Solidity escrow of about 200 lines. Pair it with a DKIM Registry verifier for `@zk-email/sdk` proofs. Track nullifiers on the blockchain to prevent replay.

## 4. Leader and subagent execution plan

In my plan, the **Lead Orchestrator** (`antigravity_personal` / `gemini-4-neon`) coordinates the work of the subagents. Check `orchestrator_capabilities` first, then use T3 `delegate_task` with explicit model tiers.

### Stage 0. Project setup, interfaces and email verification (`claude-opus-5-5` and `claude-sonnet-5-5`)

- Create the configuration files (`package.json`, `oxlint.config.ts`, `oxfmt.config.ts` and `tsconfig.json`) and set up Drizzle, TanStack Start and the Foundry workspace.
- Freeze the interface between components, including oRPC schemas, Drizzle tables, the Solidity ABI and the inputs and outputs of each zkEmail proof.
- Build and test the Ticketmaster and AXS blueprint harness with `@zk-email/sdk`. Use realistic DKIM-signed sample `.eml` fixtures until the owner supplies a genuine Ticketmaster `.eml` to verify the correctness of the extraction regexes.

### Stage 1. Design in Doop (`claude-fable-5-2` and the `doop` MCP)

- Create the PassVouch canvas and design tokens. Design the user interface mobile-first and provide complete mobile and desktop frames for all five screens. Cover the landing page and value proposition, verified swap link creation, the public deal card for buyers with the Verified Pass badge and StubHub fee comparison, the live swap tracker and transfer checklist, and the instant payout and dispute proof screen.
- Export screenshots and show them to the user for approval before implementing the user interface. Workers 2A and 2B can start in parallel.

### Stage 2. Parallel implementation in isolated worktrees (three `claude-sonnet-5-5` workers)

- **Worker 2A, contracts and zkEmail.** Implement the Solidity escrow in Foundry and both mock and real ZK Email DKIM verifiers. Build the test suite to cover unit tests, fuzzing and replay attacks. Write the Base Sepolia deployment script.
- **Worker 2B, server and wallets.** Implement the Drizzle schema and migrations. Enforce all deal state invariants on the server in oRPC procedures. Connect `better-auth`, the embedded smart wallet abstraction, the testnet USD faucet and the escrow bridge. Stream live updates through SSE.
- **Worker 2C, frontend.** Match the approved Doop frames pixel for pixel with TanStack Start, Base UI, TanStack Query, DB and Form, and `sileo`. Keep crypto jargon out of all text visible to users.

### Stage 3. Security, performance and independent visual review

- **Opus 5.5** must examine the source code of the Solidity contract for reentrancy, nullifier replay, timer griefing and front-running. Audit the oRPC invariants as well.
- **Gemini 4 Neon** must measure and improve the response time for cached navigation (under 100 ms) and INP (under 200 ms), then measure and optimize bundle size.
- **Context-free reviewer.** Give the reviewer only live desktop and mobile browser screenshots. Ask them to assess the content of the screen without any build history. Fix every finding that can be verified.

### Stage 4. Testnet deployment and handoff

- Run `bunx oxlint --fix`, `bunx oxfmt --write .`, `tsgo --noEmit`, the contract tests and end-to-end checks in a web browser.
- Deploy the prototype to Cloudflare Workers and Base Sepolia. Make it available for use on a phone so the user can test a complete swap.
