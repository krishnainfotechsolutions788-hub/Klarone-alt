# Klarone

**Status:** Living
**Last updated:** 2027-01-02

India-first ecommerce storefront for **refurbished laptops**, built around a **launch-blocking AI laptop-recommendation agent** that helps buyers who don't know hardware jargon choose by use case (college, gaming, office, editing, lightweight) from real, in-stock inventory.

## Current phase

- **Phase 0 complete:** all 13 content specs are `Status: Approved` (owner sign-off 2026-12-22).
- **Phase 1 local build complete** (walking skeleton + AI spike + Neon dev, Sentry, Upstash Redis, and Cloudflare R2 product-image storage wired and verified); local-first per owner direction.
- **Phase 2 local build complete** (catalog & browse): 28 seeded refurbished laptops / 30 variants + 8 CSV-imported products (36 in stock catalog after import), 3 grades, 7 collections, internal catalog routes, CSV import verification (10 rows → 8 valid + 2 intentional errors with report), use-case-first home, `/laptops` PLP with filters/sort/pagination/mobile sheet, collection pages, PDP with gallery/JSON-LD/compare, `/compare`, `/recommend` placeholder, SEO baseline + `/api/revalidate`.
- **Phase 3 local build complete** (search & enrichment): hybrid plain-language search with typo tolerance, semantic recall, facets, zero-result recovery, automated enrichment pipeline. Search schema (`search_document`, `search_synonym`, `search_log`; `pg_trgm` + `pgvector` + HNSW/GIN; weighted `tsv`), embedding provider (Gemini `gemini-embedding-001` @ 768 with timeout/graceful skip), enrichment (subscriber + worker: normalize specs → derive use-case tags → summary → `tsv` → embedding → denormalized columns → `index_version`; manual overrides preserved), query understanding (normalization, unit parsing, synonyms, Hinglish lexicon, constraint mapping; hard filters vs boosts), hybrid retrieval + RRF (keyword + trigram + semantic, boosts, dedupe, sorts), `GET /store/search` + `GET /api/search/suggest` (facets, pagination, URL state, 60/min rate limit, Upstash caching keyed by `index_version`), search UI (header overlay debounced/keyboard/recent/popular, results page, facets, zero-result relax chips + AI CTA, `/search` `noindex, follow`), admin basics (`GET /admin/search/insights`, synonym CRUD, `POST /admin/search/reindex`), 20-query eval (85% pass, target 90%).
- **Phase 4 local build complete (mock mode)** (cart & checkout): guest cart via Medusa core carts + httpOnly `klarone_cart_id` cookie + cart drawer/page; Indian checkout UI (states/pincodes, optional GSTIN, coupon codes via Medusa promotions, live serviceability + ETA, COD fee/cap eligibility, mock Razorpay Checkout.js flow, failed-payment retry/switch to COD, pending page); Razorpay Orders API + signature verification + raw-body HMAC webhook with `webhook_event` idempotency; COD orders with `pending_confirmation` + fee line + confirmation SLA + auto-cancel job (`cod:auto-cancel`) releasing stock; idempotent browser/webhook prepaid completion with item/stock/price revalidation → full auto-refund + email on cart change; Resend order confirmation + payment receipt emails (deduped via `notification_log`, log-only until key); guest order lookup + confirmation/pending pages; invoice placeholder hook; GA4/PostHog client `dataLayer` baseline. Without provider keys, local runs use mock Razorpay payments/refunds, static pincode serviceability, and log-only email (`docs/STATE.md` Phase 4 notes). Real provider keys + staging test-mode order remain in the deferred checklist (`SVC-05` / `DEPLOY-*`).
- **Deferred until local build is done:** Vercel, backend hosting deploy, domain/DNS, branch rules, Better Stack, staging/production envs. Checklist: `docs/STATE.md` → "Deferred checklist". R2 uses its `r2.dev` public URL for local/staging; the `cdn.klarone.in` custom domain comes with the domain/DNS work.
- **Phase 5 local build complete** (AI recommender v1): direct-fetch Groq orchestration (structured JSON extraction/ranking + streamed validated message) with deterministic rule parser, discovery-first scripted questions + Skip, SQL candidate engine over ≤ 20 in-stock laptops, ranking guardrails (ID subset, DB-only card values, numeric/hardware grounding, PII redaction, banned content/prompt-leak, injection/out-of-scope refusal), one corrective retry → secondary model → deterministic fallback, cached kill switch, daily token/cost caps, per-IP + per-session rate limits, streamed `/recommend` chat + slide-over entry points, feedback/outcome attribution (`ai_session_id`/`ai_turn_id` cart metadata), `ai_*` tables + internal routes, ≥ 50-case eval harness and 76-case dataset. 76/76 fallback baseline passed; LLM-on baseline metrics + human usefulness review are recorded in `docs/STATE.md` and `evals/README.md`.
- **Phase 6 local build complete** (accounts & post-purchase): customer email/password auth (register/login/logout, httpOnly `klarone_session` cookie, email verification, password reset via Medusa `auth.password_reset` + storefront subscriber) and conditional Google OAuth provider; account area (profile, address book, order history/detail, tracking placeholder, `can_cancel`/`can_return`); guest cart merge on login/register/Google; GST invoice PDFs (zero-dependency renderer, provisional seller/GST config, gap-free `KLRN/26-27/NNNN` numbering via `document_sequence` + transaction locks, CGST/SGST vs IGST split, HSN 8471, R2 storage, 15-min signed download URL, prepaid issuance on placement + COD issuance on `confirmCodOrder`); cancel/return requests (`return_request.request_type`, validation, duplicate-open `409`, acknowledgement emails, return-photo presigned R2 uploads); guest post-purchase lookup token for invoice + cancel; header account entry point. Provider-dependent flows remain local: Google button hidden without `GOOGLE_*` keys, Resend emails log-only `mock` without key, provisional GST/seller defaults with open `OD-002`/`OD-004`.
- **Phase 7 local build complete** (admin ops & RBAC): 7 roles / 40 permissions enforced server-side by a single custom `adminAccessMiddleware` with a default-deny central route table covering every custom and Medusa core admin route (CI inventory test), staff invite → public accept page → set password lifecycle (`72 h` single-use hashed token, password ≥12 chars), role change, immediate deactivate/reactivate, last-Super-Admin protection; admin UI shell at `/app/klarone` (permission-filtered tabs: Overview, Staff & Roles, Audit Log, Catalog Quality, Search Insights, Insights) with staff/invite management, audit filters + before/after viewer; catalog grade/profile/quality/CSV import/export/enrich admin; order ops (queues, COD confirm/cancel, order cancel, notes, return decisions, refunds list/process, remittances record/sync/reconcile, invoices list/PDF/cancel + generate, credit notes issue/list/PDF); Shiprocket live/mock shipment creation + tracking webhook (fail-closed signature check, `shipment_event` timeline, COD/order status transitions + emails); persisted runtime settings (`cod`/`policies`/`tax`) + integrations status; live insights (sales/funnel/COD-RTO/AI attribution/CSV export); admin idempotency (`Idempotency-Key`); extended notification templates. Provider-dependent paths still run in mock/log-only mode without keys (`SVC-05`).
- **Phase 8 is next locally** — provider keys and staging/hosting items remain in the deferred checklist. No external services from the deferred checklist are required for local Phase 7 beyond what is already configured (R2 for product/invoice/credit-note/return-photo storage; `GROQ_API_KEY` for AI).

## Approved stack (summary)

| Area | Choice |
|---|---|
| Storefront | Next.js App Router + TypeScript + Tailwind + shadcn/ui (Vercel Pro, Mumbai) |
| Commerce backend + admin | Medusa v2 (Node/TS) on Render Free (Singapore) first staging host; Railway Free fallback (Mumbai/Singapore) |
| Database | Neon Postgres (`tsvector` + `pg_trgm` + `pgvector` hybrid search) |
| Payments | Razorpay (UPI, cards, netbanking) + custom COD workflow; GST-inclusive INR pricing |
| Logistics | Shiprocket (serviceability, labels, tracking, COD remittance) |
| AI | Direct-fetch Groq adapter (structured JSON calls + streamed validated message) + Groq free tier (dev + month 1); deterministic SQL filter/rank base path; paid provider after month 1 (open decision) |
| Email | Resend (email-only; no SMS — courier handles delivery OTP) |
| Media | Cloudflare R2 (`cdn.klarone.in`) |
| Cache / rate limits | Upstash Redis |
| Auth | Medusa built-in (email/password + Google); staff via Cloudflare Access + Medusa admin auth + 7-role server-side RBAC |
| Observability | Sentry + Better Stack + GA4 + PostHog |
| CI/CD | GitHub Actions; protected `main` → staging auto-deploy → manual promote to production |

Full details, costs, free-tier limits, and rationale: `docs/TECH_STACK.md` and `docs/TECH_SPEC.md`.

## Principles

- **Noob-friendly first:** navigation, filters, product pages, and AI prompts lead with plain-language use cases; technical specs stay available with "what this means for you" explanations (FR-007).
- **Discovery-first AI:** a budget alone doesn't trigger a recommendation — the agent asks 1–2 plain-language questions (hard cap 3 per session) with a "Skip" option, then recommends top 3 from ≤ 20 in-stock SQL-filtered candidates (FR-008, FR-011).
- **Zero hallucination by design:** cards render from DB rows, never from LLM text; the LLM has no tools and never touches the database (FR-013, BR-007).
- **Launch-blocking AI eval gate:** ≥ 90% hard-constraint satisfaction, 0 hallucinations, ≥ 80% human usefulness, deterministic fallback verified with LLM disabled, p95 first token < ~6 s (FR-018).
- **Trust-first design:** Wellina-inspired editorial look adapted with honest Klarone content — no fake reviews, press, badges, or stats.
- **Staging-first delivery:** every change verified on staging (test keys, noindex, Neon staging branch) before production promotion.

## Documentation map

Start with `docs/DOCUMENT_REGISTRY.md` — it indexes every doc, its status, ownership, and cross-doc open decisions.

| Area | Docs |
|---|---|
| Product | `docs/PRD.md`, `docs/USER_FLOWS.md`, `docs/UI_UX_SPEC.md` |
| Architecture & data | `docs/TECH_STACK.md`, `docs/TECH_SPEC.md`, `docs/DATABASE_SCHEMA.md`, `docs/API_SPEC.md` |
| Feature specs | `docs/AI_SPEC.md`, `docs/PAYMENT_SPEC.md`, `docs/SEARCH_SPEC.md`, `docs/AUTHORIZATION_SPEC.md` |
| Delivery | `docs/IMPLEMENTATION_PLAN.md`, `docs/TEST_PLAN.md` |
| Living | `docs/STATE.md`, `docs/CHANGELOG.md`, `docs/DOCUMENT_REGISTRY.md`, `AI_WORKFLOW.md`, `RULES.md`, `evals/README.md` |

## Repository layout

```
apps/storefront     Next.js 16 App Router storefront + /api/ai/chat orchestrator (Phase 5)
apps/backend        Medusa v2 backend, worker, custom modules (refurb, search, ai, access, ops, platform), admin extensions
packages/shared     Zod schemas, types, shared constants (@klarone/shared)
evals/              AI/search eval datasets, prompts, runners + Phase 1 spike script (evals/spike)
docs/               Source-of-truth documentation
.github/workflows   CI pipeline (lint, typecheck, test, build)
```

Monorepo with pnpm workspaces confirmed at Phase 1 scaffold (OD-X01 resolved).

## Getting started (local)

Prerequisites: Node 24 (≥ 22; `cn` and pnpm 12 need Node 22+), pnpm 12 via Corepack (`corepack enable`).

```bash
pnpm install
pnpm --filter @klarone/shared build
```

### Storefront

```bash
cp apps/storefront/.env.example apps/storefront/.env.local   # then fill in values
pnpm dev:storefront            # http://localhost:3000, health at /api/health
```

Set `MEDUSA_BACKEND_URL`, `MEDUSA_PUBLISHABLE_KEY`, and `KLARONE_INTERNAL_KEY` in `apps/storefront/.env.local` (see `.env.example`); without them the server-side catalog fetch throws at request time.

Checkout (Phase 4) lives at `/checkout`; order confirmation/pending/lookup at `/orders/confirmation`, `/orders/pending`, `/orders/lookup` (all `noindex`). With no provider keys in `apps/backend/.env`, checkout runs in **local mock mode**: Razorpay uses a deterministic mock payment modal, serviceability uses a built-in Indian pincode table (`9xxxxx` unserviceable), and emails are recorded as `mock` rows in `notification_log`. Mocks are disabled automatically when `KLARONE_ENV=production`; real keys (`RAZORPAY_*`, `RAZORPAY_WEBHOOK_SECRET`, `SHIPROCKET_*`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`) and `COD_FEE_PAISE`/`COD_CAP_PAISE`/`COD_CONFIRMATION_SLA_HOURS` are documented in `apps/backend/.env.example`.

Accounts (Phase 6) live at `/account` (`/account/login`, `/account/register`, `/account/forgot-password`, `/account/reset-password`, `/account/verify-email`, protected overview/orders/addresses). Email/password auth works locally out of the box; Google sign-in stays hidden until `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` are set in `apps/backend/.env` (redirect URI `http://localhost:3000/api/auth/google/callback` locally). Reset/verification/invoice/request emails are recorded as `mock` rows in `notification_log` until `RESEND_API_KEY` + `RESEND_FROM_EMAIL` are set. Invoices use clearly labelled provisional seller/GST defaults locally (`KLARONE_SELLER_*`, `KLARONE_GST_*`, `KLARONE_INVOICE_*` in `apps/backend/.env.example`); production refuses to issue invoices without explicit seller values. Invoice PDFs (`invoices/<FY>/…`) and return photos (`returns/<orderId>/…`) use the configured R2 bucket and are served via short-lived signed URLs. See `docs/STATE.md` Phase 6 notes for verification details and open decisions.

AI recommender (Phase 5) lives at `/recommend` and via the "Ask Klarone AI" entry points (header, home band, PDP, search zero-result). Set `GROQ_API_KEY` in `apps/storefront/.env.local` for live LLM ranking/explanation; without it (or when the kill switch is ON, a daily cap is reached, or the provider fails) the same UI returns deterministic rule-based matches with an explicit notice. `GROQ_API_KEY` is server-only (never `NEXT_PUBLIC_`). In `apps/backend`, run `pnpm --filter @klarone/backend seed` (or `medusa exec` the AI seed helper) after migrations to seed prompt v1 + default config; the kill switch and daily token/cost caps live in `ai_config`. Run the eval harness with `pnpm eval:ai -- --mode llm --pace-ms 500 --label llm-v1` or `--mode fallback` (see `evals/README.md`); the dataset is `evals/dataset/v1.jsonl` (76 cases) and the runner writes gitignored artifacts to `evals/results/`. Local DNS note: `*.aws.neon.tech` needs the temporary preload noted in `docs/STATE.md`.

### Backend (Medusa v2)

Requires a Postgres database (Neon dev branch; Docker is not assumed on this machine).

```bash
cp apps/backend/.env.example apps/backend/.env   # set DATABASE_URL, JWT_SECRET, COOKIE_SECRET, KLARONE_INTERNAL_KEY
pnpm --filter @klarone/backend db:migrate        # core + custom module migrations
pnpm --filter @klarone/backend seed              # products/variants + R2 images + Phase 4 payments/shipping + Phase 5 AI prompt/config (idempotent)
pnpm --filter @klarone/backend import:catalog    # CSV validation report + import (10 rows, 2 intentional errors)
pnpm --filter @klarone/backend seed:admin        # bootstrap Super Admin (KLARONE_SUPER_ADMIN_EMAIL / KLARONE_SUPER_ADMIN_PASSWORD)
pnpm dev:backend                                 # http://localhost:9000, health at /health, admin at /app
```

Admin (Phase 7): sign in at `http://localhost:9000/app` with the bootstrapped Super Admin and open **Klarone** in the sidebar (`/app/klarone`). Invite staff under **Staff & Roles → Invite**; the invite email is log-only in mock mode (the plaintext token is never stored), and the invitee opens the public accept page (`<KLARONE_BACKEND_URL>/admin/staff/invites/accept?token=…`) to set a password (≥12 chars). Local verification scripts overwrite `staff_invite.token_hash` with a known token's SHA-256 to exercise acceptance without a real email provider. See `docs/AUTHORIZATION_SPEC.md` and `docs/STATE.md` Phase 7 notes.

The six custom modules are registered in `apps/backend/medusa-config.ts`; Phase 2 added `refurb` models (`refurb_grade`, `refurb_product_profile`, `refurb_variant_profile`) and `platform` import models (`import_job`, `import_row_error`), Phase 3 added `search` models (`search_document`, `search_synonym`, `search_log`), Phase 4 added `ops` checkout models (`order_tax_details`, `order_operations`, `cod_remittance`, `cod_remittance_order`, `document_sequence`, `invoice`, `credit_note`, `checkout_session`, `notification_log`, `shiprocket_pincode_cache`) plus `platform.webhook_event`, Phase 5 added the `ai` models (`ai_session`, `ai_turn`, `ai_message`, `ai_feedback`, `ai_outcome_event`, `ai_eval_case`, `ai_eval_run`, `ai_prompt_version`, `ai_config`, `ai_usage_daily`), and Phase 6 extended `ops` (`return_request.request_type` + open-request unique index) and wired GST invoice issuance into checkout/COD confirmation, and Phase 7 added `access` (`staff_profile`, `role_permission`, `staff_invite`, `audit_log`), `ops` (`refund_detail`, `shipment_event`), `platform` (`platform_setting`, `request_idempotency`), plus custom RBAC middleware/routes and the `/app/klarone` admin UI. Remaining modules gain models in their owning phases (`apps/backend/src/modules/README.md`). On Windows machines where the local DNS resolver refuses `*.aws.neon.tech`, run Medusa commands with the temporary preload noted in `docs/STATE.md`.

Phase 4 scripts: `pnpm --filter @klarone/backend cod:auto-cancel` cancels COD orders past their confirmation SLA and releases reserved stock (also registered as the `*/15 * * * *` Medusa scheduled job `klarone-cod-auto-cancel`). Ensure `apps/backend/.env` has `KLARONE_ENV` unset or `development` for local mock mode.

Internal catalog routes `GET /store/refurb/products` and `GET /store/refurb/products/:handle` require the `x-klarone-internal-key` header (`KLARONE_INTERNAL_KEY`); the storefront server calls them with money in integer paise. `POST /api/revalidate` requires `x-klarone-revalidate-secret` (`REVALIDATE_SECRET`) and body `{ "tags": ["catalog"], "paths": ["/laptops"] }`.

Cloudflare R2 product-image storage activates automatically when the `S3_*` values are complete in `apps/backend/.env` (otherwise Medusa uses local file storage). Verify the active provider end-to-end:

```bash
pnpm --filter @klarone/backend check:storage   # upload → public URL GET → delete
```

### AI spike (Phase 1)

```bash
cp .env.example .env     # set GROQ_API_KEY (optional: GEMINI_API_KEY)
pnpm spike:ai            # writes evals/spike/results/spike-<timestamp>.{json,md}
```

Measures structured-output reliability, first-token latency, and token usage for the draft extraction + ranking prompts on 6 sample queries; informs OD-AI01/OD-AI02/OD-AI07 and tests an embedding candidate for OD-T02.

### Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

## Environments and domains (planned)

| Environment | URLs |
|---|---|
| Production | `klarone.in` / `www.klarone.in`, `api.klarone.in`, `admin.klarone.in` (Cloudflare Access), `cdn.klarone.in` |
| Staging | `staging.klarone.in`, `api.staging.klarone.in`, `admin.staging.klarone.in` (noindex, test keys, private admin) |

Final domain/brand is an open decision (`PRD.md` OD-006 / `TECH_STACK.md` OD-T07).

## Working rules (short version)

- Docs are the source of truth; update the owning doc when behaviour changes.
- Never commit secrets, keys, or customer PII; mark unknowns `TBD` with an open-decision ID.
- Never install skills globally — project-local only, at the start of the phase that needs them (`AI_WORKFLOW.md`).
- Promote only through staging; never edit production data directly.

See `RULES.md` and `AI_WORKFLOW.md` for the full rules.

## Market

India — INR, GST-inclusive pricing, GST invoices (HSN 8471), UPI/cards/netbanking via Razorpay, Cash on Delivery where eligible.
