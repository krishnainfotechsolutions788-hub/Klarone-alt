# CHANGELOG

**Status:** Living
**Last updated:** 2026-12-22

## Entries (history so far)

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Initial project scaffolding: README, RULES, AI_WORKFLOW, DOCUMENT_REGISTRY, skeletons |
| 2026-12-22 | 0.1 | PRD drafted: MVP scope, FR/NFR/BR IDs, AI launch gate, 7-role RBAC, open decisions |
| 2026-12-22 | 0.1 | USER_FLOWS drafted: 12 journeys incl. AI consult, Razorpay, COD, staff RBAC, AI review loop |
| 2026-12-22 | 0.1 | UI_UX_SPEC drafted: Wellina-inspired trust-first design direction, section blueprint, micro-interaction and motion spec |
| 2026-12-22 | 0.1 | UI_UX_SPEC updated with tokens and layout patterns verified from live Wellina demo |
| 2026-12-22 | 0.2 | TECH_STACK drafted: approved stack, rationale, alternatives, costs, free-tier limits, open decisions |
| 2026-12-22 | 0.2 | AI_WORKFLOW updated: project-local-only skills policy and planned skills list |
| 2026-12-22 | 0.1 | TECH_SPEC drafted: components, boundaries, AI/search/checkout/webhook flows, deployment topology, ADRs and open architecture decisions |
| 2026-12-22 | 0.1 | DATABASE_SCHEMA drafted: Medusa core extension model, custom modules (refurb, search, AI, access/audit, ops, platform), indexes, retention, open decisions |
| 2026-12-22 | 0.1 | API_SPEC drafted: conventions, auth, Medusa core usage, custom store/admin routes, AI stream, webhooks, error catalogue, rate limits |
| 2026-12-22 | 0.1 | AI_SPEC drafted: turn pipeline, requirement capture, deterministic candidate engine, LLM ranking/explanation, guardrails, fallback/kill switch, logging, eval launch gate, cost caps |
| 2026-12-22 | 0.1 | `evals/` placeholder README created |
| 2026-12-22 | 0.1 | Noob-friendly direction: PRD FR-007/FR-008, USER_FLOWS J-02, UI_UX_SPEC and AI_SPEC §5.4 updated (plain-language use cases, discovery-first AI with 1–2 questions + skip) |
| 2026-12-22 | 0.1 | AI_SPEC §10.5 added: improvement loop from day 1 (baseline eval, failure taxonomy, review cadence, signals, model comparison) |
| 2026-12-22 | 0.1 | PAYMENT_SPEC drafted: Razorpay + COD lifecycles, webhooks/idempotency, refunds matrix, COD remittance/RTO, GST invoice/credit notes, reconciliation, go-live checklist |
| 2026-12-22 | 0.1 | SEARCH_SPEC drafted: plain-language query mapping, hybrid retrieval + RRF, facets, zero-result state, enrichment pipeline, synonyms, insights, eval |
| 2026-12-22 | 0.1 | AUTHORIZATION_SPEC drafted: 40-key permission catalogue, 7-role matrix, non-staff scopes, enforcement architecture, staff lifecycle, audit log, permission tests |
| 2026-12-22 | 0.1 | IMPLEMENTATION_PLAN drafted: phases 0–10 (tasks, exit criteria, decisions, skills), milestones M0–M10, critical path, risks, open decisions |
| 2026-12-22 | 0.1 | TEST_PLAN drafted: unit/integration/E2E/permission/payment/search/AI-eval/non-functional suites, CI gates, environments, severity & exit criteria, regression matrix |
| 2026-12-22 | 0.1 | Consistency pass: API admin routes/permissions aligned to AUTHORIZATION_SPEC (AI workspace, refunds + process route, invoices/credit notes, insights, cancel route, login/logout cart merge); candidate constraints add `os`; section refs fixed (TECH_SPEC §6.2, UI_UX_SPEC §5); discovery question cap aligned across PRD/USER_FLOWS/UI_UX/AI_SPEC; PRD OD-006/007, UI OD-U01, TECH_STACK v0.3 aligned; invoice phase refs aligned; living-doc status lines added |
| 2026-12-22 | 0.1 | Cleanup pass: DOCUMENT_REGISTRY rewritten (actual doc set, statuses, ownership, cross-doc open-decision index, folded template topics); root README rewritten; RULES tightened; AI_WORKFLOW paths/approval rule fixed; evals/README expanded (search eval + runner layout) |
| 2026-12-22 | 1.0 | Owner approval pass (owner said "go"): all 13 content specs moved Draft → Approved (PRD, USER_FLOWS, UI_UX_SPEC, TECH_STACK, TECH_SPEC, DATABASE_SCHEMA, API_SPEC, AI_SPEC, PAYMENT_SPEC, SEARCH_SPEC, AUTHORIZATION_SPEC, IMPLEMENTATION_PLAN, TEST_PLAN); registry updated; Phase 1 started |
| 2026-12-22 | 0.1 | Phase 1 scaffold: pnpm-workspaces monorepo (OD-X01 resolved → `TECH_SPEC.md` v0.2); `packages/shared` (AI constraints schema, use-case constants, API error catalogue); `apps/storefront` (Next 16.5.3, React 19.3.1, Tailwind 4.3.3, shadcn/ui, Medusa server-side product read with graceful fallback, `/api/health`, noindex outside production); `apps/backend` (Medusa 2.25.1, `/health`, six empty custom modules registered, admin/seed scaffolding); env examples; CI workflow + PR template; README run steps |
| 2026-12-22 | 0.1 | Phase 1 AI spike script (`evals/spike/ai-spike.ts`, `pnpm spike:ai`): Groq extraction/ranking JSON reliability + schema/ID validity + TTFT + token usage on 6 sample queries, optional Gemini embedding candidate for OD-T02; report-only output to gitignored `evals/spike/results/`; not yet run (needs `GROQ_API_KEY`) |
| 2026-12-22 | 0.1 | Phase 1 project-local skills installed: `vercel-react-best-practices`, `agent-browser` (`.agents/skills/`, `skills-lock.json`); no official Medusa v2 skill found on skills.sh (using official docs; revisit Phase 2) |
| 2026-12-22 | 0.1 | AI spike ran against Groq: script now prefers `openai/gpt-oss-120b`, adds reasoning-effort/retry-backoff and stricter schema prompt; result 6/6 extraction + 6/6 ranking JSON/schema/IDs, TTFT ~600–1200 ms, some free-tier OTPM 429 waits (~6.75 s); Gemini embedding candidate skipped (no key) |
| 2026-12-22 | 0.2 | `DATABASE_SCHEMA.md` v0.2: custom Klarone search module registers under Medusa key `search_custom` (`search` reserved by built-in Search Module); registry updated; `apps/backend/src/modules/search/index.ts` + modules README updated after Neon migration collision |
| 2026-12-22 | 0.1 | Neon dev wiring: project branches `production`/`dev`/`staging` created; repo linked to `dev` (`.neon` gitignored); Medusa core migrations applied to Neon `dev`; local `.env` files populated (gitignored) |
| 2026-12-22 | 0.1 | Sentry wiring: projects `klarone-storefront` + `klarone-backend`; Next.js SDK (`instrumentation-client.ts`, `instrumentation.ts`, server/edge configs, `global-error.tsx`, `withSentryConfig`) and backend `@sentry/node` + OTel (`instrumentation.ts`, API error handler); env examples updated; test errors verified in both projects; local walking-skeleton product + publishable key verified storefront → local Medusa read path |
| 2026-12-22 | 0.1 | GitHub remote connected (`origin` = `krishnainfotechsolutions788-hub/Klarone-alt`), existing `main` history pushed at `1243293`; CI triggered. Owner constraint recorded: keep backend hosting at $0 until first customers (Railway Free recommended for staging; upgrade before real orders). |
| 2026-12-22 | 0.1 | Upstash Redis `klarone-dev` wired: REST URL/token added to gitignored `.env` + `apps/storefront/.env.local` (and `REDIS_URL` in `apps/backend/.env`); `@upstash/redis` `^1.41.1` installed in storefront; server-side client `src/lib/redis.ts` (`getRedis()`/`isRedisConfigured()`) + 3 tests; connectivity verified (`PONG`, SET/GET/DEL). Skills `upstash-redis-js` + `upstash-ratelimit-js` installed project-local and recorded in `AI_WORKFLOW.md`; env examples updated. |
| 2026-12-22 | 0.1 | Owner direction: build local-first; Vercel/domain/hosting deferred. Added **Deferred checklist** to `docs/STATE.md` (deploy, branch rules, object storage, staging/prod Upstash, provider keys) with unchecked items; README current phase updated. Research recorded: Cloudflare R2 needs a card, alternatives Backblaze B2 (10 GB free, S3-compatible, no card) or Supabase Storage (1 GB free, no card). Branch rules need repo Admin (current account WRITE only). |
| 2026-12-22 | 0.1 | Corrected free-host comparison after checking current docs: **Railway Free = $5 usage credit every month** (not one-time; one-time $5 is the 30-day Trial) + fixed 1 vCPU/0.5 GB caps; **Render Free = 750 instance hours/month** + fixed 0.1 CPU/512 MB, with Singapore + 2 custom domains. Render is the better single-service always-on free fit; Railway is the better CPU fit but ~$5 lasts ~6 days if kept awake 24/7. Final host pick deferred to a staging test. |
| 2026-12-22 | 0.1 | Storage research corrected: **Backblaze B2 is not card-free for public images** — signup/10 GB free need no card, but a public bucket requires payment history or a one-time card payment; a private bucket needs presigned URLs. **Cloudinary** is the recommended no-card option (25 credits/mo, CDN + transforms, max 10 MB/image; community Medusa providers are v1-only, so a small custom v2 file provider is needed); **Supabase Storage** is the zero-code S3-compatible fallback (1 GB, pauses after 7 days idle). R2 remains the long-term choice once a card is available. `STATE.md` SVC-01 and the storage blocker updated; `TECH_STACK.md` D-08 change pending owner approval. |
| 2026-12-22 | 0.1 | B2 account verified: bucket `klarone-media` exists but is `allPrivate`; region `us-east-005`; S3 endpoint `https://s3.us-east-005.backblazeb2.com`. Supplied key is the **master key** (full account capabilities) — must not be used by the app; a bucket-scoped key is pending. Because the bucket is private, PDP image URLs will not work until the owner chooses: add a card + public bucket, Cloudinary for images (B2 private for invoices/backups), or a Cloudflare Worker proxy. |
| 2026-12-22 | 0.1 | **Owner chose Cloudflare R2 for storage and added a card.** Active setup: bucket `klarone-media` (APAC), public `r2.dev` URL for local/staging, API token with Object Read & Write scoped to the bucket, `region=auto`, endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`, and `acl: false` in `@medusajs/medusa/file-s3`. B2 remains unused; rotate the master key shared in chat. Docs: `STATE.md` SVC-01 + storage blocker, `TECH_STACK.md` D-08. |

## Future entries
- Implement AI recommender v1.
- Launch gate: eval pass before public traffic.

---