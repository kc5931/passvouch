# PassVouch (`passvouch.com` / `passvouch.app`) — Execution Blueprint

## 1. Product Vision
**PassVouch** is a 1-click, invisible-crypto escrow link for fan-to-fan Ticketmaster and AXS ticket transfers (shared in Reddit, X, Discord, and group chats).

- **Value prop:** ~1% fee instead of StubHub/SeatGeek's 25%–35%, zero scams, zero MetaMask, zero seed phrases, zero gas fees, dollars everywhere.
- **Target user:** Normal concert/sports/festival fans who have never used crypto.
- **Domain:** `passvouch.com` / `passvouch.app` (verified available on Cloudflare Registrar; do not register without explicit user approval).

---

## 2. Leak-Proof Cryptographic Protocol (No Scraping, No Human Judges)

Ticketmaster's seller-side `"Transfer Accepted"` email often masks recipient email and omits Section/Row/Seat, and standard email forwarding breaks DKIM signatures. PassVouch solves both with a **two-sided optimistic zkEmail protocol**:

1. **Verified Listing (Pre-listing Ownership Proof):**
   - Seller signs in with Google/Apple (`better-auth` + silent embedded smart wallet on Base).
   - Seller proves ticket ownership via 1-click narrow read-only Gmail verification (or `.eml` fallback for Outlook/Apple Mail). `@zk-email/sdk` proves the DKIM-signed Ticketmaster/AXS receipt email, extracting **Event Name, Date, Section, Row, Seat** + a **nullifier hash** (prevents double-listing).
   - App creates a shareable deal link (`passvouch.com/t/<nanoid>`) displaying a **Verified Pass** card and fee savings vs. StubHub.
2. **Escrow Lock:**
   - Buyer opens link, signs in with Google/Apple, enters their **exact Ticketmaster/AXS email**, and funds the USD price via non-chargeback rails (simulated USD faucet on Base Sepolia in prototype; Coinbase Onramp / bank rail / Peer Cash in production; **never raw credit cards**).
   - Funds lock in a non-custodial **Base USDC Escrow Smart Contract** with automatic timers (e.g., 2h for seller to transfer, 4h for buyer to inspect and accept).
3. **Native Transfer in Ticketmaster/AXS:**
   - Seller transfers the ticket normally inside the official Ticketmaster or AXS app to the buyer's exact email (zero scraping, zero bot walls).
4. **Buyer Inspection Gate:**
   - Ticketmaster emails the buyer with exact Event, Section, Row, and Seat before acceptance.
   - PassVouch UI shows an explicit confirmation checklist (*"Verify Section X, Row Y, Seat Z inside Ticketmaster BEFORE tapping Accept"*). If wrong, buyer refuses acceptance and auto-refunds at timer expiry.
5. **Trustless Settlement + 15-Minute Cryptographic Challenge Window:**
   - **Happy path (instant):** Buyer taps **"Got my pass"** -> smart contract releases USDC to seller immediately (minus ~1% fee).
   - **Anti-ghosting path:** If buyer accepts in Ticketmaster and ghosts, seller clicks **"Claim Payout"** -> zkEmail proves Ticketmaster's DKIM-signed `"Transfer Accepted"` email (matching event + post-lock timestamp + unused nullifier) -> opens a **15-minute optimistic window** -> releases USDC automatically if unchallenged.
   - **Wrong-seat dispute proof:** During the 15-minute window, if buyer accidentally accepted a wrong seat, buyer submits a zkEmail proof of their *own* DKIM-signed Ticketmaster acceptance email (which includes exact Section/Row/Seat). If `proved_seat != agreed_seat`, the contract **mathematically proves seller fraud and auto-refunds the buyer**.

---

## 3. House Tech Stack (Mandatory Defaults)
Load `standard-app-stack`, `standard-project-setup`, `standard-cloudflare`, and `standard-ui-craft-recipes` before editing.

- **Design:** **Doop** MCP (`create_canvas`, `create_tokens`, `create_frame`, `get_frame_screenshot`) for tokens, mobile + desktop screens, and visual approval BEFORE building UI.
- **Frontend & Full-Stack:** **TanStack Start** on **Cloudflare Workers** (SST/Wrangler), **React Compiler**, **Base UI** (`@base-ui/react`, shadcn `base-*` style, never Radix), shadcn `cn` (`createCn`, never `clsx` + `tailwind-merge`), Tailwind CSS (`tailwindcss-safe-area`), **TanStack Query / DB / Form / Hotkeys**, `sileo` toasts, `nuqs` URL params. Instant-interface budgets: `<100 ms` cached nav, `<200 ms` INP.
- **Backend & Database:** **oRPC** + `typia`/`zod` strict schemas + **Drizzle ORM** (Cloudflare D1 or Postgres; `createdAt`/`updatedAt`/`deletedAt`, timestamps not booleans, 21-char `nanoid`, explicit FK cascade/restrict/set null) + `better-auth` + SSE live deal status updates.
- **Tooling:** Bun, `oxlint --type-aware`, `oxfmt`, `tsgo --noEmit` (never `tsc`).
- **Onchain & Invisible Crypto:**
  - **Chain:** Base Sepolia (prototype/testnet, $0) -> Base Mainnet (production, ~$0.002/tx). **No custom token**; USDC only.
  - **Embedded Wallets & Gas:** Privy or Coinbase Smart Wallet (Google/Apple passkeys) + Coinbase CDP Paymaster (gas sponsored so users hold $0 ETH).
  - **Contracts:** Minimal Solidity escrow (`Foundry`, ~200 lines) + `@zk-email/sdk` DKIM Registry verifier + replay nullifiers.

---

## 4. Leader & Subagent Execution Plan

The **Lead Orchestrator** (`antigravity_personal` / `gemini-4-neon`) directs subagents via T3 `delegate_task` with explicit model tiers (`orchestrator_capabilities` first):

- **Stage 0 — Scaffold, Spec & zkEmail De-Risk (`claude-opus-5-5` + `claude-sonnet-5-5`):**
  - Scaffold project configs (`package.json`, `oxlint.config.ts`, `oxfmt.config.ts`, `tsconfig.json`, Drizzle, TanStack Start, Foundry workspace).
  - Freeze shared interfaces (oRPC schemas, Drizzle tables, Solidity ABI, zkEmail proof inputs/outputs).
  - Build and test the `@zk-email/sdk` Ticketmaster/AXS blueprint harness (using realistic DKIM-signed sample `.eml` test fixtures until the owner supplies a real Ticketmaster `.eml` to validate exact regexes).
- **Stage 1 — UI/UX Design in Doop (`claude-fable-5-2` + `doop` MCP):**
  - Create a PassVouch canvas, design tokens, and complete mobile-first + desktop frames for: (1) Landing / Value Prop, (2) Create Verified Swap Link, (3) Public Deal Card (buyer view with Verified Pass badge & StubHub fee comparison), (4) Live Swap Tracker & Transfer Checklist, (5) Instant Payout / Dispute Proof screen.
  - Export screenshots and present them to the user for visual approval before coding UI (while Stage 2A/2B can start in parallel!).
- **Stage 2 — Parallel Implementation in Isolated Worktrees (`claude-sonnet-5-5` × 3):**
  - **Worker 2A (Contracts & zkEmail):** Foundry Solidity escrow contract, mock/real ZK Email DKIM verifier, comprehensive unit + fuzz + replay-attack tests, Base Sepolia deployment script.
  - **Worker 2B (Backend & Invisible Wallets):** Drizzle schema + migrations, oRPC procedures enforcing all state invariants server-side, `better-auth` + embedded smart-wallet abstraction + testnet USD faucet/escrow bridge, SSE live updates.
  - **Worker 2C (Frontend UI):** TanStack Start + Base UI + TanStack Query/DB/Form + `sileo`, implementing the approved Doop frames pixel-for-pixel with zero crypto jargon visible.
- **Stage 3 — Security, Perf & Context-Free Visual QA:**
  - **Opus 5.5:** Security audit of Solidity contract (reentrancy, nullifier replay, timer griefing, front-running) and oRPC invariants.
  - **Gemini 4 Neon:** Measure and optimize nav latency (<100ms), INP (<200ms), and bundle size.
  - **Context-Free Reviewer:** Inspect live desktop + mobile browser screenshots with zero build history; fix all provable findings.
- **Stage 4 — Testnet Deploy & Handoff:**
  - Run `bunx oxlint --fix`, `bunx oxfmt --write .`, `tsgo --noEmit`, contract tests, and browser E2E checks.
  - Deploy live testnet prototype to Cloudflare Workers + Base Sepolia so the user can test a full end-to-end swap from their phone.
