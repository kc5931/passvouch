# PassVouch

PassVouch holds the money in escrow while two fans transfer a ticket. Read `BLUEPRINT.md` first for the protocol and stage plan.

## Documentation

Write in the first person singular when referring to the author. Distinguish the simulator, the Base Sepolia deployment and the proposed mainnet system.

## Commands

- `bun run dev`: `portless passvouch vite dev`
- `bun run build`: `vite build` (pre-deploy only; also regenerates `src/routeTree.gen.ts`)
- `bun run test`: Vitest (`src/**/*.test.ts`, Node env, config in `vitest.config.ts` so TanStack/Cloudflare plugins stay out)
- `bun run test:contracts`: `cd contracts && forge test` (needs `~/.foundry/bin` on `PATH`)
- `bun run lint:fix`, `bun run format`, `bun run typecheck` (`tsgo`) before every push

## Stack and conventions

- TanStack Start on Cloudflare Workers, Base UI, shadcn `cn` (`createCn` in `src/lib/utils.ts`), Tailwind v4 + `tailwindcss-safe-area`, React Compiler (via `@rolldown/plugin-babel`), oRPC, Drizzle (D1), better-auth.
- `@cloudflare/vite-plugin` is pinned to `1.72.2` because v2 dropped `wrangler.jsonc` support (needs `cloudflare.config.ts`). Revisit when migrating.
- Never use Radix, `clsx`, or `tailwind-merge`.
- Workers rules: no Node-only APIs, no in-process caches, `nodejs_compat` on, never `custom_domain: true` (see `standard-cloudflare`).

## Contracts

- `contracts/lib/` is gitignored. After a fresh clone: `git clone --depth 1 --branch v1.18.0 https://github.com/foundry-rs/forge-std contracts/lib/forge-std && rm -rf contracts/lib/forge-std/.git`.
- Solidity 0.8.28, optimizer on, remapping `forge-std/` in `contracts/foundry.toml`.

## zkEmail harness (`src/lib/zkemail/`)

- `dkim.ts`: RFC 6376 RSA-SHA256 verifier on Web Crypto, static and Cloudflare DoH key resolvers. Trust only the selected header fields covered by `h=` (bottom-most per name) in `DkimResult.signed`. Rejects `l=`, unsigned `From`, misaligned `d=`.
- `parsers.ts` (+ `normalize.ts`, `hashes.ts`): provider detection, receipt/claim/dispute extractors, keccak256 nullifiers. Email layouts are assumptions modelled on public templates. Retune the `TEMPLATES` regexes (and `blueprints.ts` to match) once real `.eml` samples exist.
- `verifier.ts`: orchestration plus policy checks (event, lock time, buyer email).
- `blueprints.ts`: `@zk-email/sdk` blueprint definitions and lazy hosted-prover adapter. The SDK is ~116 MB and not Workers-safe, so never import it statically. `initZkEmailSdk` must receive an options object (`{}`), else `createBlueprint` throws.
- `fixtures.ts`: generates RSA-2048 keys and signed `.eml` fixtures at test time. Test-only.
