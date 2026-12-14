# RaidGuild Accounting

Wallet-gated accounting dashboard for RaidGuild treasury reporting.

## Product Scope

RaidGuild Accounting links treasury holdings, manually entered accounting
activity, DAO proposal data, RIPs, and imported reporting data into member-facing
quarterly and annual financial reports.

The app uses cash-basis accounting: money counts when it moves. Taxable raid
revenue is gross client revenue, with spoils tracked as 10% of gross raid
revenue and subcontractor payouts tracked as expenses for P&L and raid
accounting.

Treasury portfolio views are read-only and focus on current holdings, asset
allocation, account breakdowns, sync freshness, and stablecoin rebalancing
guidance. Stablecoin allocation targets 25% stables and 75% other assets, with a
5 percentage point tolerance.

Hat Steward views show mapped role Safes, link each Safe to its Hats Protocol
role, and display active incoming Superfluid streams projected by quarter.

Paid machine endpoints expose published reports and complete active Hat Steward
snapshots to delegated agents acting for current RaidGuild members. Capability,
payment, signature, privacy, and provenance metadata is published at
`/.well-known/agents.json`, with an LLM-readable index at `/llms.txt`.

## Architecture

- Next.js App Router renders the wallet-gated dashboard.
- Drizzle ORM models accounting records, treasury accounts, balance snapshots,
  quarter workflow state, audit records, and entity/address book records.
- Treasury balance snapshots are synced from environment-configured accounts and
  cached for member-visible reads.
- Hat Steward role Safe mappings are stored in Postgres. Admins choose Hats from
  the configured Hats tree and enter the Safe address for each steward role.
- Published quarter reports and exports are member-visible. Draft,
  ready-for-review, reopened, and administrative accounting workflows remain
  restricted to the appropriate roles.
- Sensitive configuration and real financial data are environment-driven. The
  public repo must not hardcode treasury addresses, DAO addresses, RPC URLs, API
  keys, bank data, or classified accounting records.

## Permissions

- Member access is wallet-gated through SIWE and current RaidGuild DAO shares.
- Admin/write access is derived from Accounting Steward Hat ownership.
- Cleric access is database-managed by admins and is limited to raid-oriented
  accounting workflows.
- Portfolio and published report views are read-only for authorized users.

## Getting Started

Install dependencies:

```bash
pnpm install
```

Copy local environment placeholders:

```bash
cp .env.example .env.local
```

Run the development server:

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

For a local HTTPS proxy or remote development tunnel, set the public app URL
and allowed dev origins in your ignored local environment file:

```env
NEXT_PUBLIC_APP_URL=https://your-dev-origin.example
NEXT_ALLOWED_DEV_ORIGINS=your-dev-origin.example
```

Then run the proxy-friendly dev server:

```bash
pnpm dev:proxy
```

Point your local proxy at [http://127.0.0.1:3001](http://127.0.0.1:3001).
Keep machine-specific proxy hostnames and URLs out of committed source.

## Scripts

- `pnpm dev`: start the local Next.js dev server.
- `pnpm dev:proxy`: start the local Next.js dev server on `127.0.0.1:3001` for a local HTTPS proxy or remote development tunnel.
- `pnpm build`: create a production build.
- `pnpm start`: run the production build.
- `pnpm lint`: run ESLint.
- `pnpm test:unit`: run the Node unit test suite.
- `pnpm test:e2e`: run Playwright responsive smoke tests.
- `pnpm test:e2e:install`: install the Playwright Chromium browser.
- `pnpm db:generate`: generate Drizzle SQL migrations from the schema.
- `pnpm db:migrate`: apply Drizzle migrations to `DATABASE_URL`.
- `pnpm db:reset:local`: drop and recreate the local `public` schema, then run migrations.
- `pnpm db:studio`: open Drizzle Studio for local database inspection.

## End-to-End QA

The Playwright suite checks public and gated dashboard routes across mobile,
tablet, and desktop viewports. It uses the local database state that is already
present. Detail-page checks skip with a clear message when the local database
does not contain a matching quarter or report.

On a fresh Ubuntu server, install browser system dependencies once:

```bash
pnpm exec playwright install-deps chromium
```

Then install the Chromium browser bundle:

```bash
pnpm test:e2e:install
```

Run the suite:

```bash
pnpm test:e2e
```

The tests start the Next.js dev server with `E2E_AUTH_ENABLED=true` and use a
local-only mock session endpoint for member, cleric, and admin route coverage.
That endpoint returns 404 unless `E2E_AUTH_ENABLED=true` and the app is not
running in production.

## Contributor Workflow

Before implementation, review, or publication work, follow the
[session workflow](docs/session-workflow.md). It defines repository-specific
planning, verification, privacy, migration, independent-review, approval, and
closeout gates.

When handling pull-request feedback, also follow the
[PR review comment workflow](docs/pr-review-workflow.md).

## Release Tagging

Releases use reviewed, annotated Semantic Versioning tags on `main`. Follow the
[release tagging workflow](docs/tagging-workflow.md) to choose, verify, and
publish a version.

## Stack

- Next.js App Router.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Neon Postgres.
- Drizzle ORM.
- RaidGuild brand color tokens.

## Security Notes

The repo is public. Do not commit real treasury addresses, DAO addresses, RPC URLs, API keys, bank data, or classified accounting records.

Use `.env.local` for local secrets. `.env.example` should contain only placeholder keys.
Drizzle CLI commands also load `.env`, with `.env.local` overriding it when present.
The app targets Neon in production. At runtime it uses Neon HTTP for Neon URLs and the standard `pg` driver for localhost database URLs, so local Postgres works in both the app and migrations.
`pnpm db:reset:local` refuses non-localhost database URLs and protected database names, but it is still destructive for the selected local database.

RaidGuild member access is checked with `DAO_SHARE_TOKEN_ADDRESS`, the DAOhaus/Baal ERC-20 shares token. `DAO_SHARE_THRESHOLD` is written as a human share amount such as `100`.
`HATS_CONTRACT_ADDRESS` is the Hats Protocol contract address used for hats-based permissions, formatted as a `0x`-prefixed EVM address. Use the deployed Hats contract for the target network, or a local test contract address for local chain testing.
`ANGRY_DWARF_HAT_ID` is the Hat that grants admin access. It should be set to the Accounting Steward Hat (`1822.6`), which replaced the Angry Dwarf Hat; the variable keeps its original name so existing deployments continue to work. Provide the full Hat ID as a decimal or hex string, not the dotted ID. It requires `HATS_CONTRACT_ADDRESS` to function.
`HATS_SUBGRAPH_URL` enables the Hat Stewards admin picker and role metadata. `HATS_SUBGRAPH_AUTH_TOKEN` is optional and is sent as an `Authorization: Bearer ...` header for private or API-keyed subgraphs. `HAT_STEWARDS_TREE_ID` defaults to `1822` for the RaidGuild tree, and `HAT_STEWARDS_CHAIN_ID` defaults to `100` for Gnosis. `HATS_API_URL` defaults to the public Hats API used to resolve live module authorities. `HATS_IPFS_GATEWAY_URL` defaults to `https://ipfs.filebase.io/ipfs` and is used to resolve Hat metadata names, authorities, and responsibilities. The default is a public, rate-limited gateway; point the variable at a dedicated gateway if one becomes available.
`SUPERFLUID_SUBGRAPH_URL` defaults to Superfluid's public Gnosis endpoint and powers Hat Steward incoming streams, claimable balances, and lifetime streamed-in totals.

`X402_ACCOUNTING_ENDPOINT_PRICE` sets the universal price for every paid
accounting machine endpoint. The report and Hat Steward capabilities share the
configured x402 network, facilitator, payee, timeout, and endpoint price.

`ENCRYPTION_KEY` must be a base64-encoded 32-byte key. Multiple-key rotation requires stable `key-id:base64-key` entries. To generate a local development key:

```bash
openssl rand -base64 32
```

`SESSION_SECRET` must be at least 32 characters. To generate a local development value:

```bash
openssl rand -base64 32
```

## Database Deployment

The `Database` GitHub Actions workflow checks generated migrations on pull requests and applies committed migrations on pushes to `main`.

Production migrations require a GitHub Actions production environment secret named `DATABASE_URL`.

If Vercel is deployed through the Git integration, its production build may start at the same time as the migration workflow. For strict migration-before-deploy ordering, deploy Vercel from GitHub Actions after the migration job instead of using Vercel's automatic Git deployment.

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
