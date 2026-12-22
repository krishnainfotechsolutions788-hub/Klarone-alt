# STATE

**Status:** Living
**Last updated:** 2026-12-22

## Current reality
- Documentation phase complete: all 13 content specs are `Status: Approved` (owner sign-off 2026-12-22). Living docs: README, RULES, AI_WORKFLOW, DOCUMENT_REGISTRY, STATE, CHANGELOG, `evals/README.md`.
- Phase 1 (foundation / walking skeleton + AI spike script): **local build complete and verified**. Local-first external wiring done for Groq AI spike, Neon dev/staging branches, Sentry (SDK + test events), Upstash Redis (`klarone-dev`, REST client + verified connectivity), and GitHub remote/CI. **Owner direction (2026-12-22): build local-first; do not connect Vercel/domain/hosting yet.** Deferred items are listed in the checklist below.
- Repo root: `D:\Contribution\Klarone3`; git repo on `main`, tracking `origin/main` (`origin` = `https://github.com/krishnainfotechsolutions788-hub/Klarone-alt.git`). Last pushed commit before the Upstash wiring: `ceaecf2`. Repo is currently public; branch rules are pending a repo **Admin** (current account has WRITE, not admin).
- Branch structure planned: protected `main` → staging auto-deploy → manual promote to production.

## Deferred checklist — not needed for local build
Only checked `[x]` items are done. Everything unchecked is intentionally left for when we move from local build to staging/production.

### Local / repo foundation (done)
- [x] Monorepo scaffold + CI workflow (`Lint, typecheck, test, build`)
- [x] Neon `dev` branch migrated; local walking-skeleton product + publishable key
- [x] Sentry storefront + backend projects, SDK wiring, test events verified
- [x] Groq key + AI spike run (`openai/gpt-oss-120b`)
- [x] Upstash Redis `klarone-dev` REST URL/token stored locally; `@upstash/redis` client added; ping/SET/GET/DEL verified
- [x] GitHub remote `origin` + `main` pushed; CI green on `1243293` and `ceaecf2`
- [x] Project-local skills installed: `vercel-react-best-practices`, `agent-browser`, `upstash-redis-js`, `upstash-ratelimit-js`

### Deferred until the local build is ready for staging
- [ ] **DEPLOY-01** Decide backend host (`OD-X07` / `OD-T06`) and create account/token. Test **Render Free (Singapore)** first for one always-on service + custom domain; fall back to **Railway Free** if 0.1 CPU is too slow. Upgrade before real orders.
- [ ] **DEPLOY-02** Create separate staging + production env files from the `.env.example` files (separate secrets per environment; never commit).
- [ ] **DEPLOY-03** Deploy Medusa backend to the host (`MEDUSA_WORKER_MODE=shared`, `DISABLE_MEDUSA_ADMIN=true` on free 0.5 GB) against the Neon `staging` branch; run core migrations; create staging sales channel + publishable key.
- [ ] **DEPLOY-04** Deploy storefront to Vercel staging (`NEXT_PUBLIC_SITE_ENV=staging` noindex, `MEDUSA_BACKEND_URL`, staging publishable key). **Owner deferred Vercel until the local build is done.**
- [ ] **DEPLOY-05** GitHub branch rule/ruleset on `main` (require PR + status check `Lint, typecheck, test, build`, restrict direct pushes, block force pushes). **Needs repo Admin** — current account has WRITE only.
- [ ] **DEPLOY-06** Buy domain, move DNS to Cloudflare, connect staging/apex/`www`/`api`/`cdn` (`OD-006` / `OD-T07`).
- [ ] **DEPLOY-07** Cloudflare Access in front of `admin.staging.<domain>` (needs domain).
- [ ] **DEPLOY-08** Better Stack uptime monitors on backend `/health` and storefront `/api/health`.
- [ ] **DEPLOY-09** Sentry auth token for source-map uploads (optional; local Sentry CLI OAuth token is user-level, not an app secret).
- [ ] **DEPLOY-10** Production: Neon `production` branch migrations, production env/secrets, production deploy + manual promote/rollback check.

### Deferred external services / decisions
- [ ] **SVC-01** Object storage for product images. **B2 account created (2026-12-22):** bucket `klarone-media` exists but is `allPrivate`; region `us-east-005`; endpoint `https://s3.us-east-005.backblazeb2.com`. The master application key was supplied — **do not use it in the app**; create a bucket-scoped key (`listFiles`, `readFiles`, `writeFiles`, `deleteFiles`). Cloudflare R2 requires a card even on the free tier. **B2 public buckets also require a payment history or a one-time card payment** (verified 2026-12-22), so the current private bucket cannot serve PDP images. Decision pending: **(A)** add a card to B2 and make `klarone-media` public (official `@medusajs/file-s3` provider, 10 GB free + egress 3× stored); **(B)** use **Cloudinary** for product images (25 credits/mo, no card, CDN + transforms; needs a small custom Medusa v2 file provider) and keep B2 private for invoices/backups; or **(C)** keep B2 private and serve through a Cloudflare Worker proxy (no card, extra code). **Supabase Storage** remains the zero-code S3-compatible fallback (1 GB, no card, pauses after 7 days idle). Local dev uses Medusa local file storage meanwhile. Update `TECH_STACK.md` D-08 once the owner approves.
- [ ] **SVC-02** Upstash staging + production databases (separate from `klarone-dev`) and their REST URLs/tokens.
- [ ] **SVC-03** Backend Medusa Redis modules/session store (`projectConfig.redisUrl` + Redis modules). `REDIS_URL` is already stored in `apps/backend/.env`; not wired into Medusa yet.
- [ ] **SVC-04** `GEMINI_API_KEY` (optional) to test the embedding candidate for `OD-T02`.
- [ ] **SVC-05** Later-phase provider keys: Razorpay, Resend, Shiprocket, GA4/PostHog (Phases 4–9).

## What exists
- Documentation set (19 core files + `evals/README.md`) — all content specs Approved; `TECH_SPEC.md` v0.2 (OD-X01 resolved).
- Monorepo scaffold: pnpm 12.5.1 workspaces, Node 22+ (`package.json`, `pnpm-workspace.yaml`, `.editorconfig`, `.gitignore`, `.env.example`).
- `packages/shared` (`@klarone/shared`): AI constraint schema + use-case/GPU constants (`src/ai.ts`), API error catalogue from `API_SPEC.md` §9 (`src/errors.ts`); compiled to `dist`; 6 unit tests.
- `apps/storefront`: Next.js 16.5.3 + React 19.3.1 + Tailwind 4.3.3 + shadcn/ui (`radix-nova`, `cn`, Geist font); home page reads Medusa Store API server-side via `@medusajs/js-sdk` and renders an honest "backend not connected" state when unconfigured/unreachable; `/api/health`; robots noindex outside `NEXT_PUBLIC_SITE_ENV=production` (3 unit tests); `AGENTS.md` from Next template; Sentry Next.js SDK 11.29.0 (`instrumentation-client.ts`, `instrumentation.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`, `global-error.tsx`, `withSentryConfig` with source-map upload disabled unless `SENTRY_AUTH_TOKEN` is set); `@upstash/redis` `^1.41.1` with server-side client `src/lib/redis.ts` (`getRedis()` lazily returns a client or `null` when unset; 3 unit tests).
- `apps/backend`: Medusa v2.25.1 backend + admin; `/health` route; six custom modules registered and empty (`refurb`, `search` as module key `search_custom` because `search` is reserved by Medusa, `ai`, `access`, `ops`, `platform`); admin scaffolding + i18n stub; seed script stub; `medusa-config.ts`; Sentry Node SDK 11.29.0 + OpenTelemetry exporter wired via `instrumentation.ts` (`registerOtel`) and `src/api/middlewares.ts` error handler; `REDIS_URL` populated in local `.env` for future Redis wiring.
- `evals/`: `README.md` (layout + rules), `package.json`, `tsconfig.json`, `spike/ai-spike.ts` — standalone Groq extraction/ranking spike; latest run: `openai/gpt-oss-120b`, 6/6 extraction and ranking JSON + schema + ID validity, TTFT ~600–1200 ms, ~910–1117 tokens/call; some free-tier OTPM 429s waited ~6.75 s; embedding candidate skipped without `GEMINI_API_KEY`.
- CI: `.github/workflows/ci.yml` (Node 24, pnpm 12.5.1, frozen lockfile, shared build, lint, typecheck, test, build) + `.github/PULL_REQUEST_TEMPLATE.md`.
- Env examples: `.env.example` (Groq/Gemini + Upstash REST), `apps/backend/.env.example` (`DATABASE_URL`, CORS, secrets, `REDIS_URL`, S3, Sentry), `apps/storefront/.env.example` (Medusa, site env, revalidate, Sentry, Upstash REST); root `README.md` run steps. Local gitignored env files exist at repo root `.env`, `apps/backend/.env`, `apps/storefront/.env.local` (dev values only; secrets never committed).
- External dev wiring: Neon project `late-sound-64228297` (`aws-ap-southeast-1`) with branches `production` (default), `dev`, `staging`; `.neon` repo context points at `dev` (gitignored); Medusa core migrations applied to Neon `dev`; dev sales channel, publishable key (in `apps/storefront/.env.local`), and walking-skeleton product. Sentry org `klarone` with projects `klarone-storefront` (`javascript-nextjs`) and `klarone-backend` (`node`); test events verified in both projects. Upstash Redis database `klarone-dev` (id `a301a48a-c512-4ca7-82d7-420fe9f49897`, host `thorough-pheasant-80360.upstash.io`); REST URL/token stored only in gitignored `.env` + `apps/storefront/.env.local`; connectivity verified with `@upstash/redis` (`PONG`, SET/GET/DEL).
- Project-local skills installed (committed in `.agents/skills/`, pinned in `skills-lock.json`): `vercel-react-best-practices`, `agent-browser`, `upstash-redis-js`, `upstash-ratelimit-js`. No official Medusa v2 skill found on skills.sh at Phase 1 (using official docs; revisit Phase 2).
- Verified locally: `pnpm install` (lockfile passes supply-chain policy), `pnpm lint`, `pnpm typecheck`, `pnpm test` (12 tests: shared 6, storefront 6), `pnpm build` (shared + storefront + backend admin); Upstash client `ping` returns `PONG` with storefront env; backend `/health` returns 200 against Neon `dev`; storefront `/api/health` reports `medusaConfigured: true` and `/` renders the walking-skeleton product from local Medusa.

## In progress
- Phase 1 local walking skeleton + AI spike complete; **Phase 2 (catalog & browse) can start locally** without any deferred external services.
- GitHub Actions CI: green on `1243293` and `ceaecf2`; verify the new Upstash commit after push.
- First custom-module migration deferred until models exist in the owning phases (Neon `dev` is migrated for Medusa core; empty custom modules have no models to migrate yet).
- Open decision inputs from the AI spike are recorded in report only; OD-AI01, OD-AI02, OD-AI07, and OD-T02 stay open until eval-gate data and an embedding-provider check exist.

## Blockers / risks
- **Branch protection needs repo Admin.** Current GitHub account (`Naitik2408`) has WRITE permission, not ADMIN, so it cannot create branch rules/rulesets on `main`. Ask the org owner/admin (`krishnainfotechsolutions788-hub`) to grant Admin or apply the rule: Settings → Rules → Rulesets → New branch ruleset → target `main` → require PR + status check `Lint, typecheck, test, build` + block force pushes. Deferred until deploy setup anyway.
- **Backend free-host choice (corrected 2026-12-22; final pick deferred to a staging test).** Both Railway Free and Render Free are **monthly** allowances, not one-time:
  - **Railway Free:** $0, **no credit card**, **$5 usage credit every month** (the one-time $5 is only the 30-day Trial). Fixed per-service caps **1 vCPU / 0.5 GB**, 1 project / 3 services, 1 replica; **0 custom domains** and **no region choice** on Free; sleeps after **5–10 min without outbound traffic**. Rates: RAM $10/GB/mo, CPU $20/vCPU/mo, egress $0.05/GB. At full 0.5 GB + 1 vCPU, 24/7 ≈ **$25/mo**, so the $5 credit lasts ~**6 days if kept awake**; with sleep it lasts longer (under ~4.8 awake hours/day fits). When the credit is exhausted, services stop until the next cycle (hard $0 cap).
  - **Render Free:** $0, no card, **750 instance hours per workspace per month** (~744 h = one service 24/7 in a 31-day month). Fixed **0.1 vCPU / 512 MB**, but **2 custom domains** and **Singapore region** included; spins down after **15 min without inbound traffic** (~1 min cold start); no free background workers (use `MEDUSA_WORKER_MODE=shared`); no shell/one-off jobs on Free (run migrations via pre-deploy command or locally against Neon staging); 5 GB bandwidth + 500 build minutes/month on the Hobby workspace; Render may suspend free services for uncommonly high outbound traffic.
  - **Practical read:** for one service **always-on within free** + Singapore + a custom domain, **Render Free is the better free fit**, accepting the weak 0.1 CPU (fine for a low-traffic staging API that mostly waits on Neon/Groq; slower cold starts). If you want **more CPU** and can tolerate sleep/no custom domain/no region choice, **Railway Free** is better. **Fly.io Free** is not a no-card option for Medusa: $1 one-time/7 days without a card, $5/month only with a card, and over $5 it auto-moves to Developer and bills the whole month. **Koyeb Free** needs card verification. Test the walking skeleton on **Render Free (Singapore)** first when we deploy; fall back to **Railway Free** if 0.1 CPU is too slow. **Neither free tier is safe for live Razorpay webhooks/AI streaming; upgrade before real orders.**
- **Object storage: R2 and B2 both need a card for public product images.** R2 requires a payment method to enable even on the free tier. B2 signup is card-free with 10 GB free and egress up to 3× stored, but a **public bucket** requires payment history or a small card payment; a private bucket requires presigned URLs, which do not work for PDP images. **Current B2 state:** bucket `klarone-media` is `allPrivate` in `us-east-005`; the supplied master key must not be used by the app (create a bucket-scoped key). Choose one: add a card and make the bucket public (official S3 provider), use **Cloudinary** for images and keep B2 private for invoices/backups, or proxy B2 through a Cloudflare Worker. For a fully no-card launch, **Cloudinary** is the simplest fit (25 credits/mo = 25 GB storage or 25 GB bandwidth or 25k transforms, CDN + automatic format/quality, max 10 MB/image; needs a small custom Medusa v2 file provider). **Supabase Storage** is the zero-code S3-compatible fallback (1 GB, no card, pauses after 7 days idle). Move to **R2** once a card is acceptable and bandwidth grows (zero egress, 10 GB free). Update `TECH_STACK.md` D-08 after owner approval.
- **Local machine DNS caveat:** the configured resolver returns "Query refused" for `*.aws.neon.tech`, so Node `pg`/Medusa need a temporary preload workaround (`%TEMP%\neon-dns-preload.cjs` resolving `*.neon.tech` via `1.1.1.1`) or a local DNS change to 1.1.1.1/8.8.8.8. Not committed; Neon CLI/API works without it.
- **Backend Sentry error handler** currently captures Medusa 4xx validation errors (e.g., missing publishable key) as Sentry issues; filter expected client errors during observability hardening.
- **Groq free-tier limits:** spike saw OTPM 429s and ~6.75 s retry waits, so eval runs should budget for retries.
- Razorpay plugin compatibility on Medusa v2 (OD-T04) blocks Phase 4 checkout.
- Stock source (own inventory vs dropship) TBD.
- COD cap/fee, return window, warranty terms, GST rate/margin scheme TBD.
- Domain / legal entity / GSTIN TBD.
- Open owner inputs (deferred, not blocking local build): backend host account/token; staging/prod domains (`OD-006`/`OD-T07`); object storage choice + credentials; Vercel; Better Stack; staging/prod Upstash; optional `GEMINI_API_KEY`; `SENTRY_AUTH_TOKEN`.

## Next steps
1. Continue the local build: start **Phase 2 — catalog & browse** (`docs/IMPLEMENTATION_PLAN.md`); replace the seed stub with India-first seed data and build the use-case-first home/PLP/PDP against local Medusa + Neon `dev`.
2. When the local build is ready to deploy, work through the **Deferred checklist** (backend host → Neon `staging` migrations → object storage choice (B2/Supabase) → Vercel staging → Better Stack + domains → branch rule with an Admin → production).
3. Resolve remaining open decisions as phases require.
