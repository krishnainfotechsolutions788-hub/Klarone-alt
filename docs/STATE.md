# STATE

**Status:** Living
**Last updated:** 2026-12-22

## Current reality
- Documentation phase complete: all 13 content specs are `Status: Approved` (owner sign-off 2026-12-22). Living docs: README, RULES, AI_WORKFLOW, DOCUMENT_REGISTRY, STATE, CHANGELOG, `evals/README.md`.
- Phase 1 (foundation / walking skeleton + AI spike script): local scaffold complete and verified; external cloud setup (Neon, hosting, R2, CI remote, AI key) pending owner inputs.
- Repo root: `D:\Contribution\Klarone3`; git repo on `main` with local commit(s), no remote yet.
- Branch structure planned: protected `main` → staging auto-deploy → manual promote to production.

## What exists
- Documentation set (19 core files + `evals/README.md`) — all content specs Approved; `TECH_SPEC.md` v0.2 (OD-X01 resolved).
- Monorepo scaffold: pnpm 12.5.1 workspaces, Node 22+ (`package.json`, `pnpm-workspace.yaml`, `.editorconfig`, `.gitignore`, `.env.example`).
- `packages/shared` (`@klarone/shared`): AI constraint schema + use-case/GPU constants (`src/ai.ts`), API error catalogue from `API_SPEC.md` §9 (`src/errors.ts`); compiled to `dist`; 6 unit tests.
- `apps/storefront`: Next.js 16.5.3 + React 19.3.1 + Tailwind 4.3.3 + shadcn/ui (`radix-nova`, `cn`, Geist font); home page reads Medusa Store API server-side via `@medusajs/js-sdk` and renders an honest "backend not connected" state when unconfigured/unreachable; `/api/health`; robots noindex outside `NEXT_PUBLIC_SITE_ENV=production` (3 unit tests); `AGENTS.md` from Next template.
- `apps/backend`: Medusa v2.25.1 backend + admin; `/health` route; six custom modules registered and empty (`refurb`, `search`, `ai`, `access`, `ops`, `platform`); admin scaffolding + i18n stub; seed script stub; `medusa-config.ts`.
- `evals/`: `README.md` (layout + rules), `package.json`, `tsconfig.json`, `spike/ai-spike.ts` — standalone Groq extraction/ranking spike (JSON validity, schema validity, TTFT, total latency, token usage, optional Gemini embedding candidate) writing report-only output to gitignored `evals/spike/results/`.
- CI: `.github/workflows/ci.yml` (Node 24, pnpm 12.5.1, frozen lockfile, shared build, lint, typecheck, test, build) + `.github/PULL_REQUEST_TEMPLATE.md`.
- Env examples: `.env.example` (Groq/Gemini), `apps/backend/.env.example`, `apps/storefront/.env.example`; root `README.md` run steps.
- Project-local skills installed (committed in `.agents/skills/`, pinned in `skills-lock.json`): `vercel-react-best-practices`, `agent-browser`. No official Medusa v2 skill found on skills.sh at Phase 1 (using official docs; revisit Phase 2).
- Verified locally: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm test` (9 tests: shared 6, storefront 3), `pnpm build` (shared + storefront + backend admin); `pnpm spike:ai` fails with a clear message when `GROQ_API_KEY` is unset.

## In progress
- Phase 1 external setup (blocked on owner inputs): Neon dev/staging branches, backend host choice + deploy, Vercel staging project + noindex domain, Cloudflare R2 bucket + S3 creds, Sentry + Better Stack, GitHub remote + branch protection, Groq key for the AI spike run.
- First custom-module migration deferred until models exist in the owning phases (no Postgres URL yet; empty modules have no models to migrate).

## Blockers / risks
- Owner inputs needed: `GROQ_API_KEY` (and optional `GEMINI_API_KEY`) to run the spike; Neon `DATABASE_URL` for dev/staging; backend host Railway vs Fly.io (OD-X07 / OD-T06); staging domain (OD-006 / OD-T07); R2 bucket + credentials; GitHub remote/org + branch protection; accounts for Vercel, Railway/Fly, Cloudflare, Sentry, Better Stack, Upstash.
- Groq free-tier limits during launch month.
- Razorpay plugin compatibility on Medusa v2 (OD-T04) blocks Phase 4 checkout.
- Stock source (own inventory vs dropship) TBD.
- COD cap/fee, return window, warranty terms, GST rate/margin scheme TBD.
- Domain/legal entity/GSTIN TBD.

## Next steps
1. Owner provides the inputs above; run `pnpm spike:ai` and record Groq model/latency findings against OD-AI01, OD-AI02, OD-AI07, OD-T02.
2. Deploy Phase 1 walking skeleton to staging (Neon branch + backend host + R2 + Vercel staging + observability) and push repo to GitHub with protected `main`; verify Phase 1 exit criteria.
3. Start Phase 2 — catalog & browse (`docs/IMPLEMENTATION_PLAN.md`).

---
