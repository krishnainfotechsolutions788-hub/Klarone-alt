# STATE

**Status:** Living
**Last updated:** 2026-12-22

## Current reality
- Documentation phase complete: all 13 content specs are `Status: Approved` (owner sign-off 2026-12-22). Living docs: README, RULES, AI_WORKFLOW, DOCUMENT_REGISTRY, STATE, CHANGELOG, `evals/README.md`.
- Phase 1 (foundation / walking skeleton + AI spike script): local scaffold complete and verified; local-first external wiring done for Groq AI spike, Neon dev/staging branches, and Sentry (SDK + test events). Hosting, Vercel, R2, Better Stack, Upstash, GitHub remote, and domain/DNS remain pending owner inputs; GitHub/Vercel/domain were deferred by the owner to the next day.
- Repo root: `D:\Contribution\Klarone3`; git repo on `main` with local commit(s), no remote yet.
- Branch structure planned: protected `main` → staging auto-deploy → manual promote to production.

## What exists
- Documentation set (19 core files + `evals/README.md`) — all content specs Approved; `TECH_SPEC.md` v0.2 (OD-X01 resolved).
- Monorepo scaffold: pnpm 12.5.1 workspaces, Node 22+ (`package.json`, `pnpm-workspace.yaml`, `.editorconfig`, `.gitignore`, `.env.example`).
- `packages/shared` (`@klarone/shared`): AI constraint schema + use-case/GPU constants (`src/ai.ts`), API error catalogue from `API_SPEC.md` §9 (`src/errors.ts`); compiled to `dist`; 6 unit tests.
- `apps/storefront`: Next.js 16.5.3 + React 19.3.1 + Tailwind 4.3.3 + shadcn/ui (`radix-nova`, `cn`, Geist font); home page reads Medusa Store API server-side via `@medusajs/js-sdk` and renders an honest "backend not connected" state when unconfigured/unreachable; `/api/health`; robots noindex outside `NEXT_PUBLIC_SITE_ENV=production` (3 unit tests); `AGENTS.md` from Next template; Sentry Next.js SDK 11.29.0 (`instrumentation-client.ts`, `instrumentation.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`, `global-error.tsx`, `withSentryConfig` with source-map upload disabled unless `SENTRY_AUTH_TOKEN` is set).
- `apps/backend`: Medusa v2.25.1 backend + admin; `/health` route; six custom modules registered and empty (`refurb`, `search` as module key `search_custom` because `search` is reserved by Medusa, `ai`, `access`, `ops`, `platform`); admin scaffolding + i18n stub; seed script stub; `medusa-config.ts`; Sentry Node SDK 11.29.0 + OpenTelemetry exporter wired via `instrumentation.ts` (`registerOtel`) and `src/api/middlewares.ts` error handler.
- `evals/`: `README.md` (layout + rules), `package.json`, `tsconfig.json`, `spike/ai-spike.ts` — standalone Groq extraction/ranking spike (JSON validity, schema validity, TTFT, total latency, token usage, retry waits, optional Gemini embedding candidate) writing report-only output to gitignored `evals/spike/results/`. Latest run: `openai/gpt-oss-120b`, 6/6 extraction and ranking JSON + schema + ID validity, TTFT ~600–1200 ms, ~910–1117 tokens/call; some free-tier OTPM 429s waited ~6.75 s before retry; embedding candidate skipped without `GEMINI_API_KEY`.
- CI: `.github/workflows/ci.yml` (Node 24, pnpm 12.5.1, frozen lockfile, shared build, lint, typecheck, test, build) + `.github/PULL_REQUEST_TEMPLATE.md`.
- Env examples: `.env.example` (Groq/Gemini), `apps/backend/.env.example` (now includes `SENTRY_DSN`, `SENTRY_ENVIRONMENT`), `apps/storefront/.env.example` (now includes `NEXT_PUBLIC_SENTRY_DSN`, optional `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`); root `README.md` run steps. Local gitignored env files exist at repo root `.env`, `apps/backend/.env`, `apps/storefront/.env.local` (dev values only; secrets never committed).
- External dev wiring completed: Neon project `late-sound-64228297` (`aws-ap-southeast-1`) with branches `production` (default), `dev`, and `staging`; `.neon` repo context points at `dev` and is gitignored; Medusa core migrations applied to Neon `dev`; local dev DB has a sales channel, a publishable API key linked to it (stored in `apps/storefront/.env.local`), and one "Klarone Walking Skeleton Laptop" product. Sentry org `klarone` with projects `klarone-storefront` (`javascript-nextjs`) and `klarone-backend` (`node`); test events verified in both projects (storefront `KLARONE-STOREFRONT-1`; backend `KLARONE-BACKEND-1`).
- Project-local skills installed (committed in `.agents/skills/`, pinned in `skills-lock.json`): `vercel-react-best-practices`, `agent-browser`. No official Medusa v2 skill found on skills.sh at Phase 1 (using official docs; revisit Phase 2).
- Verified locally: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (9 tests: shared 6, storefront 3), `pnpm build` (shared + storefront + backend admin); `pnpm spike:ai` fails with a clear message when `GROQ_API_KEY` is unset and succeeds with `openai/gpt-oss-120b`; backend `/health` returns 200 against Neon `dev`; storefront `/api/health` reports `medusaConfigured: true` and `/` renders the walking-skeleton product from local Medusa.

## In progress
- Phase 1 external setup (partially done; remaining items blocked on owner inputs/decisions): backend host choice + deploy (Railway vs Fly.io vs Render; OD-X07 / OD-T06), Vercel staging project + noindex domain, Cloudflare R2 bucket + S3 creds, Better Stack, Upstash Redis, GitHub remote + branch protection, and staging/production env files. GitHub/Vercel/domain work was deferred by the owner.
- First custom-module migration deferred until models exist in the owning phases (Neon `dev` is migrated for Medusa core; empty custom modules have no models to migrate yet).
- Open decision inputs from the AI spike are recorded in `docs/STATE.md`/report only; OD-AI01, OD-AI02, OD-AI07, and OD-T02 stay open until eval-gate data and an embedding-provider check exist.

## Blockers / risks
- Owner inputs needed: backend host decision (OD-X07 / OD-T06) + credentials; staging domain (OD-006 / OD-T07); R2 bucket + credentials; GitHub remote/org + branch protection; Vercel; Better Stack; Upstash; optional `GEMINI_API_KEY` for the embedding candidate. `SENTRY_AUTH_TOKEN` is also needed for Sentry source-map uploads (local Sentry CLI OAuth token is user-level, not an app secret).
- Local machine DNS caveat: the configured resolver returns "Query refused" for `*.aws.neon.tech`, so Node `pg`/Medusa need a temporary preload workaround (`%TEMP%\neon-dns-preload.cjs` resolving `*.neon.tech` via `1.1.1.1`) or a local DNS change to 1.1.1.1/8.8.8.8. Not committed; Neon CLI/API works without it.
- Backend Sentry error handler currently captures Medusa 4xx validation errors (e.g., missing publishable key) as Sentry issues; consider filtering expected client errors during observability hardening.
- Groq free-tier limits during launch month; spike saw OTPM 429s and ~6.75 s retry waits, so eval runs should budget for retries.
- Razorpay plugin compatibility on Medusa v2 (OD-T04) blocks Phase 4 checkout.
- Stock source (own inventory vs dropship) TBD.
- COD cap/fee, return window, warranty terms, GST rate/margin scheme TBD.
- Domain/legal entity/GSTIN TBD.

## Next steps
1. Owner decides backend host (Railway/Fly.io/Render) and supplies remaining credentials (R2, Better Stack, Upstash, Vercel, GitHub, domain); create staging/production env files from the examples.
2. Deploy Phase 1 walking skeleton to staging (Neon `staging` branch + backend host + R2 + Vercel staging + observability), verify Phase 1 exit criteria, and push repo to GitHub with protected `main`.
3. Start Phase 2 — catalog & browse (`docs/IMPLEMENTATION_PLAN.md`); replace the seed stub with India-first seed data and resolve remaining open decisions as phases require.

---
