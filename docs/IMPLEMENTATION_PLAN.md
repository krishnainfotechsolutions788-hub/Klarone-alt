# IMPLEMENTATION PLAN: Klarone

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Phased build plan: sequence, tasks, deliverables, exit criteria, dependencies, milestones, launch gate, skills to install per phase |
| Source of truth | This document owns sequencing and phase gates. Requirements live in `PRD.md`; architecture in `TECH_SPEC.md`; AI quality gates in `AI_SPEC.md`; testing detail in `TEST_PLAN.md` |
| Related docs | All docs under `docs/`; `AI_WORKFLOW.md` (skills policy), `AUTHORIZATION_SPEC.md` (RBAC), `PAYMENT_SPEC.md` (Razorpay/COD), `SEARCH_SPEC.md` (search/enrichment) |

## 2. Delivery principles

- **Walking skeleton first.** Get Next.js storefront + Medusa v2 backend + Neon + R2 + staging deploy talking end-to-end in Phase 1 before adding features.
- **Staging-first promotion.** Every change merges to protected `main` → auto-deploys to staging → verified on staging → manual promote to production (`TECH_SPEC.md` §6.2). No direct production changes.
- **Docs are the source of truth.** Every phase updates `STATE.md`, `CHANGELOG.md`, and any spec whose behaviour changed, in the same PR as the code (NFR-009).
- **Vertical slices.** Each phase ends with something demonstrable on staging, not just backend plumbing.
- **AI is launch-blocking and eval-gated.** No public traffic until the eval gate in `AI_SPEC.md` §12 passes (FR-018).
- **Noob-friendly by default.** Every storefront and AI surface leads with plain-language use cases (FR-007, FR-008, `AI_SPEC.md` §5.4).
- **Server-side security from the start.** RBAC on admin routes, internal keys for internal routes, signature verification on webhooks, secrets only in env vars — built into each phase, not bolted on in Phase 9.
- **Project-local skills only.** Skills are installed at the start of the phase that needs them (never globally), verified on skills.sh, and recorded in `AI_WORKFLOW.md`.
- **Owner sign-off at phase gates.** A phase is done when its exit criteria are met on staging and the owner confirms.

## 3. Definition of done (every phase)

- [ ] Tasks in the phase completed; code reviewed (PR) and merged to `main`.
- [ ] CI green: lint, typecheck, unit/integration tests for the phase's scope.
- [ ] Deployed and verified on staging (test keys, staging Neon branch, noindex).
- [ ] Exit criteria below met and demonstrated (screenshots/recording/eval report).
- [ ] `STATE.md` and `CHANGELOG.md` updated; affected specs updated.
- [ ] No secrets committed; new env vars documented in `.env.example` and deployment env.
- [ ] RBAC/audit applied to any new admin action; rate limits on any new public route.
- [ ] Open decisions needed for the *next* phase resolved or explicitly deferred.

## 4. Phase overview

| Phase | Name | Core FRs | Exit gate (summary) | Indicative effort* |
|---|---|---|---|---|
| 0 | Docs & decisions | — | Docs approved; Phase 1 blockers resolved | 1–2 days (remaining) |
| 1 | Foundation / walking skeleton | — | Staging URL serves storefront + Medusa API + DB + R2 + health checks + CI; AI spike script run | 3–5 days |
| 2 | Catalog & browse | FR-001–FR-004, FR-007, FR-040–FR-042, FR-062 | 25+ seed SKUs live on staging; CSV import works; home/PLP/PDP with Wellina look + plain-language nav | 6–9 days |
| 3 | Search & enrichment | FR-005, FR-006, FR-046 | Hybrid search + facets + zero-result; enrichment pipeline; 20-query eval passes; search insights admin | 5–8 days |
| 4 | Cart & checkout | FR-020–FR-027, FR-033 | Prepaid (Razorpay test) + COD orders complete end-to-end on staging with emails; webhooks idempotent | 7–10 days |
| 5 | AI recommender v1 | FR-008, FR-010–FR-014, FR-017, FR-019 | Discovery-first chat + deterministic engine + Groq ranking + fallback/kill switch; eval gate passing on staging | 7–10 days |
| 6 | Accounts & post-purchase | FR-030–FR-032, FR-044 | Email/Google auth, order history, tracking, invoice PDF, cancel/return requests | 4–6 days |
| 7 | Admin ops & RBAC | FR-041, FR-043, FR-045, FR-047, FR-048, FR-050 | All 7 roles enforced server-side + audit log; COD ops, Shiprocket, refunds, credit notes, insights | 6–9 days |
| 8 | AI observability | FR-015, FR-016, FR-049 | Session explorer, feedback, eval export, eval run compare, provider/prompt switch, kill switch UI | 4–6 days |
| 9 | Launch readiness | FR-060–FR-064, SC-001–SC-008 | Security review, a11y/perf/SEO, legal pages, monitoring, backups, KYC, launch-gate run signed off | 5–8 days |
| 10 | Post-launch | — | Weekly review loop operating; paid LLM decision; roadmap | Ongoing |

\* Indicative dev-days for one experienced full-stack developer with AI assistance; estimates are `TBD` to confirm with the owner (OD-IP01). Parallelism possible where noted.

```mermaid
flowchart LR
    P0["0 Docs"] --> P1["1 Foundation"]
    P1 --> P2["2 Catalog & browse"]
    P2 --> P3["3 Search & enrichment"]
    P2 --> P4["4 Cart & checkout"]
    P3 --> P5["5 AI recommender v1"]
    P4 --> P5
    P4 --> P6["6 Accounts & post-purchase"]
    P4 --> P7["7 Admin ops & RBAC"]
    P6 --> P7
    P5 --> P8["8 AI observability"]
    P7 --> P9["9 Launch readiness"]
    P8 --> P9
    P9 --> P10["10 Post-launch"]
```

## 5. Phase details

### Phase 0 — Docs & decisions

**Goal:** Complete, consistent, owner-approved documentation set; blockers for Phase 1 resolved.

| Task | Notes |
|---|---|
| Finish remaining docs | `IMPLEMENTATION_PLAN.md`, `TEST_PLAN.md` |
| Cleanup pass | `DOCUMENT_REGISTRY.md`, root `README.md`, `RULES.md` |
| Consistency review | Cross-doc IDs, states, open decisions |
| Owner approval pass | Move docs from Draft → Approved (owner sign-off) |
| Resolve Phase 1 blockers | Domain/DNS plan (OD-006), Neon/Railway/Fly accounts, repo/org setup, branch protection |

**Deliverables:** approved docs; accounts ready; decision log of resolved open decisions.
**Exit criteria:** all docs consistent; owner marks docs Approved; no open decision blocks Phase 1.
**Skills:** none.

### Phase 1 — Foundation / walking skeleton (+ AI spike script)

**Goal:** Deployed, observable walking skeleton on staging; early validation of AI provider/latency risk.

| Task | Notes |
|---|---|
| Monorepo scaffold | `apps/storefront` (Next.js App Router + TS + Tailwind + shadcn/ui), `apps/backend` (Medusa v2), `packages/shared` (Zod schemas, types), `evals/`. Package manager: pnpm workspaces (OD-X01 resolved) |
| Local dev environment | Docker/Neon dev branch, `.env.example`, README run steps, seed script stub |
| Neon setup | Dev + staging branches; prod branch later; pooled connection for serverless; migrations workflow |
| Cloudflare R2 | Bucket + S3-compatible credentials wired to Medusa file provider; `cdn.klarone.in` |
| Backend hosting | Railway or Fly.io trial (OD-X07), region Mumbai/Singapore; health endpoint `/health`; env vars |
| Storefront hosting | Vercel Pro project, staging domain, noindex on staging, headers/redirects baseline |
| CI skeleton | GitHub Actions: lint, typecheck, build; protected `main`; PR template; staging auto-deploy |
| Observability baseline | Sentry projects (storefront + backend), Better Stack uptime checks on `/health` |
| Custom module scaffolding | Register empty Medusa custom modules from `DATABASE_SCHEMA.md` (refurb, search, ai, access, ops, platform) + first migration |
| **AI spike script** | Standalone script (not production): call Groq free-tier model(s) from the backend region with the draft extraction + ranking prompts on 5–10 sample queries; measure structured-output reliability, first-token latency, tokens; confirm streaming vs non-streaming approach (OD-AI01). Also test one embedding candidate (OD-T02) on sample laptop text |
| Auth baseline | Medusa admin login reachable; customer auth routes reachable; Cloudflare Access on `admin.staging` |
| Project-local skills | `vercel-react-best-practices`, `agent-browser`, `find-skills` (optional), Medusa v2 skill (TBD) |

**Deliverables:** staging URLs (storefront, API, admin) serving a minimal page + Medusa `/health`; CI pipeline; spike report (in `evals/` or `STATE.md`).
**Exit criteria:** storefront on staging fetches a product list from Medusa backed by Neon; image upload to R2 returns a CDN URL; `/health` monitored; spike report records Groq model/latency findings and confirms OD-AI01 direction; no secrets in repo.
**Decisions to settle:** OD-X07 (host), OD-T07/OD-006 (domains for staging at least), OD-AI01/OD-AI02 (spike input), OD-T02 candidate list.

### Phase 2 — Catalog & browse

**Goal:** A noob-friendly, Wellina-inspired storefront browsing a real seeded catalog.

| Task | Notes |
|---|---|
| Refurb data model | `refurb_grade`, `refurb_product_profile`, `refurb_variant_profile` migrations; Medusa product/variant links |
| Grades | Seed proposed grade definitions (OD-D08 / OD-002 values pending); admin-editable in Phase 7, seed via script now |
| Seed catalog | 25+ realistic refurbished laptop SKUs with specs, grades, battery %, warranty, MRP/selling price, use-case tags, images |
| CSV import (backend) | Import job + row validation (`import_job`, `import_row_error`), report; admin UI polish in Phase 7 |
| Collections / categories | Use-case collections: Gaming, Student/College, Business/Office, Creator, Lightweight + budget collections; Medusa categories/collections |
| Design system | Tokens from `UI_UX_SPEC.md` §1.4 (forest/lime/sage, Instrument Serif + Geist, radii, pill buttons); header, footer, buttons, cards, badges, forms |
| Home page | Blueprint sections feasible without fake data (`UI_UX_SPEC.md` §5) — hero, use-case entry, featured products, trust/refurb explanation, AI band entry (links to `/recommend` placeholder) |
| PLP / collections | Product grid, plain-language filter groups first + technical specs expandable, sort, pagination, mobile filter sheet |
| PDP | Gallery, condition grade explanation, battery %, warranty, specs with "what this means for you", pincode check placeholder, compare (up to 3) |
| SEO baseline | SSR product/collection pages, metadata, JSON-LD Product/Offer, breadcrumbs, canonical, sitemap, robots, OG images |
| ISR + revalidation | Tag-based revalidation endpoint `/api/revalidate`; Medusa product events trigger it |
| Motion/micro-interactions | Hover/active states, reveals, reduced-motion support per `UI_UX_SPEC.md` §7 |
| Project-local skills | `vercel-composition-patterns`, `web-design-guidelines`, `frontend-design`, `review-animations` |

**Deliverables:** staging storefront with home, 4+ use-case collections, PLPs, PDPs, compare; seeded 25+ SKUs; CSV import working via script/API.
**Exit criteria:** a user can browse by plain-language use case and open a PDP with real specs/prices; CSV import of 10 rows with 2 intentional errors produces a clear validation report; Lighthouse/Web Vitals baseline captured; SSR pages indexable on prod config.
**Decisions to settle:** OD-003 stock source (affects seed/import shape), OD-D08 grade labels/thresholds, OD-007 tokens/logo direction (provisional tokens already approved).

### Phase 3 — Search & enrichment

**Goal:** Hybrid plain-language search with typo tolerance, semantic recall, facets, zero-result recovery, and an automated enrichment pipeline.

| Task | Notes |
|---|---|
| Search schema | `search_document`, `search_synonym`, `search_log` migrations; pg_trgm + pgvector + HNSW/GIN indexes; `tsv` generated column |
| Embedding provider | Pin model/dimension (OD-T02 / OD-S01); provider wrapper with timeout + graceful skip |
| Enrichment pipeline | Medusa subscriber + worker job: normalize specs → derive use-case tags → plain-language summary → `tsv` → embedding → denormalized columns → `index_version`; manual overrides preserved; statuses + retries |
| Query understanding | Normalization, unit parsing, synonyms, Hinglish lexicon, plain-language → constraint mapping (`SEARCH_SPEC.md` §5.1–5.2); hard filters vs boosts |
| Hybrid retrieval + RRF | Keyword + trigram + semantic channels; RRF fusion; boosts; dedupe; sort options |
| `/store/search` + `/api/search/suggest` | Facets, pagination, URL state, rate limits, Upstash caching keyed by `index_version` |
| Search UI | Header overlay (debounced, keyboard nav, recent/popular), results page, facets, zero-result state with relax chips + AI CTA, loading/error states |
| Admin search basics | `GET /admin/search/insights`, synonym CRUD, reindex endpoint (minimal UI; full polish Phase 7) |
| Search eval | `evals/search/` 20-query set incl. "gaming laptop", "student laptop under 30k", "Latitude 5420"; pass target per `SEARCH_SPEC.md` §12 |
| Project-local skills | `supabase-postgres-best-practices` |

**Deliverables:** working search on staging; enrichment job visible in logs; search eval report; search insights data accumulating.
**Exit criteria:** 20-query eval meets target (≥ 90% expected product in top 5; zero-result cases show suggestions/relax options; no explicit constraint violated); misspelled model query returns correct product; enrichment re-runs on product edit; p95 search latency target measured; `/search` noindex.
**Decisions to settle:** OD-T02/OD-S01 embeddings, OD-S03 tag taxonomy, OD-S04 Hinglish lexicon, OD-X08 cache TTLs, OD-X06 job scheduling mechanism.

### Phase 4 — Cart & checkout

**Goal:** Complete purchase flow on staging with Razorpay test payments and COD, idempotent webhooks, and confirmation emails.

| Task | Notes |
|---|---|
| Cart | Guest cart (httpOnly cookie) via Medusa carts; add/update/remove; cart drawer; stock/price validation; cart merge on login (after Phase 6) |
| Checkout UI | Address form (Indian states/pincodes), optional GSTIN, serviceability + ETA, shipping option, totals with COD fee, coupon code support |
| Serviceability + COD | `POST /store/shipping/serviceability` backed by Shiprocket (test) with pincode cache; COD eligibility rules (cap/fee config, OD-005) |
| Razorpay provider | Resolve OD-T04: v2-compatible plugin vs custom payment provider module; server-created orders from Medusa totals; Checkout.js; auto-capture setting |
| Payment completion | Browser callback + webhook both call one idempotent completion workflow; capture/fail/pending/retry/expiry handling |
| COD workflow | Custom Medusa workflow: COD order placement with `order_operations`, `cod_status = pending_confirmation`, COD fee line, stock reservation, auto-cancel expiry job |
| Webhooks | `/hooks/razorpay` raw-body HMAC verification, `webhook_event` idempotency, store-then-process via worker; Shiprocket webhook stub |
| Order emails | Resend integration via Medusa notification module; order confirmation + payment receipt templates; staging test sends |
| Order lookup | Guest confirmation page via order ID + email (`POST /store/orders/lookup`) with rate limiting |
| Analytics events | Server-side order events baseline + GA4/PostHog purchase event (funnel completion later Phase 9) |
| Project-local skills | Playwright/E2E skill (TBD); `supabase-postgres-best-practices` if new queries |

**Deliverables:** staging checkout working for prepaid (Razorpay test UPI/card) and COD; emails sent; webhook tests passing; confirmation page.
**Exit criteria:** SC-002 partial — test customer completes a Razorpay test order and a COD order on staging with confirmation email and receipt; duplicate webhook returns 200 without duplicate order/email; invalid signature rejected; failed payment shows retry/COD option; COD order records `pending_confirmation`; browser-closed payment still completes via webhook; invoice placeholder hook ready for Phase 6.
**Decisions to settle:** OD-T04 (Razorpay provider), OD-005 (COD cap/fee/SLA), OD-P02 (cancellation cutoff), OD-P06 (reservation expiry), OD-004 (legal entity for invoice, needed before Phase 6 invoicing), OD-X06 (job scheduling).

### Phase 5 — AI recommender v1

**Goal:** Launch-blocking, discovery-first AI recommender with deterministic base path, Groq ranking, guardrails, fallback/kill switch — passing the eval gate on staging.

| Task | Notes |
|---|---|
| AI schema + config | `ai_session`, `ai_turn`, `ai_message`, `ai_feedback`, `ai_outcome_event`, `ai_prompt_version`, `ai_config`, `ai_usage_daily` migrations; seed prompt v1 + config |
| Deterministic candidate engine | `POST /store/ai/candidates`: hard-constraint SQL filters over in-stock variants, deterministic scoring, pool ≤ 20, tie-breakers, no-match `failed_constraints` + ordered relaxation options |
| Deterministic parser | Rule-based requirement parsing for kill-switch/fallback mode + guided chips fallback |
| Discovery-first orchestration | `/api/ai/chat` (Next route handler): pre-checks, PII redaction, extraction call (structured), scripted discovery questions + jargon guardrail + "Skip" + 3-question cap, candidate fetch, ranking call (structured), guardrail validation, streaming |
| Guardrails | Zod validation, ID subset, numeric-claim grounding, banned-content/prompt-leak checks, one corrective retry → deterministic fallback |
| Fallback chain + kill switch | Primary → secondary → deterministic with notice; `ai_config.kill_switch` cached in Upstash, no deploy; daily token/cost caps → deterministic |
| Chat UI | Full `/recommend` page + slide-over panel entry points (home AI band, header, PDP CTA, zero-result CTA); prompt chips; discovery chips; requirement summary chips in plain language; streamed message; top-3 cards from DB rows; feedback thumbs + reason chips; outcome events (`sendBeacon`); disclaimer |
| Rate limiting | Per-IP + per-session caps in Upstash; 429 handling before stream |
| Logging | Session/turn logging async, candidate snapshot, latency/first-token/tokens/cost, outcome attribution (`ai_session_id`/`ai_turn_id` in cart metadata; purchase handler) |
| Eval harness + dataset | `evals/` runner + ≥ 50-case dataset (target 75); metrics: hard-constraint satisfaction, hallucination check, human usefulness, fallback-only run, latency, guardrail suite |
| Eval iteration | Tune prompt, extraction, deterministic scoring, discovery script against dataset; compare runs; record baseline + final passing run |
| Project-local skills | Vercel AI SDK skill (TBD), `skill-creator` (optional) |

**Deliverables:** working AI consult on staging across all entry points; eval report with per-metric results; fallback-only run verified; kill switch demonstrated; session/turn data in DB.
**Exit criteria (launch gate preview — final sign-off in Phase 9):** ≥ 90% hard-constraint satisfaction; 0 hallucinations; ≥ 80% human usefulness (rating process per OD-AI04); deterministic fallback 100% with LLM disabled; p95 first token < ~6 s on staging; guardrail safety suite 100%; discovery-first behaviour verified (budget-only query asks a plain-language question, never RAM/SSD jargon, offers Skip).
**Decisions to settle:** OD-AI01 (streaming approach), OD-AI02 (model IDs/temps/timeouts), OD-AI03 (reply language), OD-AI04 (human rating process), OD-AI06 (dataset sign-off), OD-X02 (orchestration placement if latency issues).

### Phase 6 — Accounts & post-purchase

**Goal:** Customer accounts and post-purchase self-service, plus GST invoice PDFs.

| Task | Notes |
|---|---|
| Customer auth | Medusa email/password + Google OAuth via storefront BFF; httpOnly session cookie; email verification; password reset; login/register/forgot/reset pages; guest cart merge on login |
| Account area | Profile, addresses, order history, order detail with tracking, invoice download link, cancel/return request forms + status |
| Invoice generation | Worker job: sequential gap-free number via `document_sequence` (locked transaction), seller/buyer snapshot, place-of-supply CGST/SGST/IGST, HSN 8471, PDF renderer (OD-X04), R2 storage, `invoice` row; auto-generate on order placement (prepaid) / COD confirmation; `GET /store/orders/:id/invoice` signed URL; email link |
| Cancel/return requests | `POST /store/orders/:id/cancel-request`, `return-request`; `return_request` rows; customer status view; admin decision UI in Phase 7 |
| Project-local skills | `vercel-react-best-practices` refresh if needed |

**Deliverables:** customer can register/login (email + Google on staging), see orders, download invoice PDF; cancel/return request creates a request.
**Exit criteria:** SC-002 fully met (staging Razorpay + COD orders have confirmation email + sequential GST invoice PDF); concurrent test orders produce unique gap-free numbers; customer A cannot access customer B's order/invoice/address; invoice shows correct CGST/SGST vs IGST split for test states; PDF stored in R2 and served by signed URL.
**Decisions to settle:** OD-002 (GST rate/margin scheme — CA), OD-X04 (PDF renderer), OD-004 (legal entity/GSTIN), OD-P05 (invoice timing/credit-note handling).

### Phase 7 — Admin ops & RBAC

**Goal:** Operable back office with 7-role server-side RBAC, audit log, COD/order operations, Shiprocket logistics, refunds, and insights.

| Task | Notes |
|---|---|
| RBAC core | `staff_profile`, `role_permission`, `staff_invite`, `audit_log`; role→permission seed (40 keys, `AUTHORIZATION_SPEC.md` §4–5); RBAC middleware; route→permission table for custom + core admin routes; default deny; `GET /admin/access/me`; last-Super-Admin protection; CI route-inventory test |
| Staff lifecycle | Invite → email → accept → set password; resend/revoke; role change; deactivate/reactivate (session revoke); audit |
| Admin UI shell | Admin surface within `admin.klarone.in` (Medusa admin extensions or separate admin UI — OD-IP02): nav filtered by permissions, Staff & Roles page, Audit log viewer (Super Admin) |
| Catalog admin | Refurb field editors (product + variant), grade management, CSV import UI + report, catalog quality dashboard, enrich/re-enrich, search insights/synonyms/reindex UI |
| Order ops | Order ops detail, queues, COD confirm/cancel, internal notes, return decisions, cancellation, refund request/process (Razorpay refund + COD bank/UPI payout with reference), remittances sync/reconcile, invoice generate/cancel, credit notes |
| Shiprocket | Live/test credentials, shipment creation (label/pickup), tracking webhook → `shipment_event`, status transitions, shipped/delivered emails, RTO handling |
| Settings | COD cap/fee, SLA, store policies, tax settings (Finance/Super Admin) |
| Insights | Sales, funnel, COD/RTO, AI attribution endpoints + admin views (start with live queries — OD-A07) |
| Notifications | Remaining transactional emails: shipped, delivered, refund/credit note, return status, staff invite |
| Permission tests | Role matrix allow/deny, escalation, ownership, internal key, audit assertions (`AUTHORIZATION_SPEC.md` §11) |
| Project-local skills | `agent-browser` (admin E2E verification) |

**Deliverables:** admin operational on staging; staff can be invited and see only permitted areas; audit log populated; COD and prepaid order lifecycles operable end-to-end; Shiprocket test shipment + tracking webhook works; refunds and credit notes work.
**Exit criteria:** SC-006 met (Super Admin creates staff with role; user sees/acts only on permitted areas); every admin route mapped to a permission (CI test passes); escalation matrix tests pass; audit rows written for privileged mutations; COD order confirmed → shipped → delivered → remittance reconciled; return approved → refund → credit note; refund idempotent; Shiprocket webhook invalid signature rejected; no route leaks PII to Developer/Analyst.
**Decisions to settle:** OD-AU01 (Medusa RBAC vs custom), OD-AU02/OD-AU09 (MFA/IdP), OD-AU03–05, OD-T05/OD-P09 (RazorpayX vs manual), OD-P01/P02/P07, OD-A07 (insights computation), OD-T06/OD-X07 (host final).

### Phase 8 — AI observability

**Goal:** The Developer's daily improvement loop works end-to-end (FR-049, SC-007).

| Task | Notes |
|---|---|
| Admin AI workspace UI | Sessions explorer with filters (outcome, feedback, fallback, entry point, model, prompt version, date, text), session detail (redacted conversation, constraints, filters, candidates + scores, top 3, guardrails, latency/tokens/cost, outcomes) |
| Eval workflow | One-click "Add to eval dataset" from a turn/session → `ai_eval_case` candidate → approve/reject → export JSONL with `dataset_version` to `evals/` (OD-A05); eval runs list/detail/compare; trigger/import run results |
| Controls | Kill switch toggle (confirm + audit), primary/fallback model switch, prompt version create/activate, caps — all audited, cached in Upstash |
| Metrics dashboard | Consult count, fallback rate, guardrail rejection rate, p50/p95 first token + total latency, tokens/cost per consult, feedback ratio, no-match rate, AI-attributed conversion; `ai_usage_daily` charts |
| Outcome completeness | Verify impression → PDP click → add to cart → purchase attribution end-to-end; feedback reason chips; outcome events |
| Improvement loop rehearsal | Run the §10.5 loop once: find a failing session → add eval case → export dataset v2 → adjust prompt → run eval → compare → activate → monitor; document timings |
| Project-local skills | `skill-creator` (optional, if a repeated Klarone workflow emerges) |

**Deliverables:** admin AI workspace on staging; exported dataset v2 in `evals/`; eval run comparison view; kill switch and model/prompt switches working with audit entries.
**Exit criteria:** SC-007 met (bad session → inspect → add to eval dataset in under 2 minutes, timed); kill switch toggled from UI takes effect without deploy (verify within cache TTL); model/prompt activation requires passing eval comparison; Developer sees redacted data only; Analyst sees aggregates only; no PII in any AI admin payload.
**Decisions to settle:** OD-A05 (eval export delivery), OD-AI05/OD-X05 (retention), OD-AU06 (audit retention), any UX gaps found in review.

### Phase 9 — Launch readiness

**Goal:** Production-ready, compliant, monitored, and signed off against every success criterion.

| Task | Notes |
|---|---|
| Production environments | Prod Neon branch, prod R2 bucket/CDN, prod Vercel + backend host, prod env vars, custom domains, Cloudflare DNS/TLS, production Razorpay live keys + webhook, Shiprocket live credentials, Resend domain (SPF/DKIM/DMARC) |
| Launch-gate eval run | Frozen dataset version on staging with production-like config; all thresholds met; owner sign-off recorded in `ai_eval_run`; paid-provider decision input documented (OD-001) |
| Security review | Secrets audit, headers/CSP, auth/session checks, RBAC route inventory, rate limits, webhook signatures, dependency scan, OWASP top-10 pass; zero open P0/P1 (SC-008) |
| Performance & a11y | Core Web Vitals "Good" p75 mobile on PLP/PDP (SC-004); WCAG 2.1 AA pass on key flows; reduced-motion check; cross-device check |
| SEO | Sitemap, robots, canonical, JSON-LD validation, OG images, noindex on staging, `/search` noindex |
| Legal & trust pages | Privacy policy, T&C, returns/warranty/shipping policies, FAQs, contact, grievance contact, DPDP consent banner (FR-061, FR-063) |
| Policy configuration | COD cap/fee/SLA, return window, warranty, shipping charges, GST config — final values published |
| Monitoring & alerts | Sentry alerts, Better Stack uptime on storefront/API/webhooks, AI cost/fallback alerts, webhook-failure alerts, reconciliation reminders |
| Backups & runbooks | Nightly logical backup to R2 + restore drill; runbooks: kill switch, Razorpay outage, Shiprocket outage, refund manual path, rollback deploy |
| Analytics | GA4 + PostHog funnel (view → search/AI → PDP → add to cart → checkout → purchase), server-side order events, AI attribution (FR-060) |
| Launch rehearsal | Full `TEST_PLAN.md` regression on staging; prod smoke checklist; small live transaction + refund; rollback test |
| Project-local skills | `agent-browser` for final smoke |

**Deliverables:** production live (or soft-launched) after owner sign-off; launch checklist complete; eval gate signed off; runbooks; backup verified.
**Exit criteria:** SC-001…SC-008 all evidenced; go-live checklist in `PAYMENT_SPEC.md` §11 complete; no open P0/P1 security findings; prod smoke test passes; staging still protected/noindex.
**Decisions to settle:** OD-001/OD-T01 (paid LLM provider after month 1), OD-008 (launch date), all remaining business/legal ODs (OD-002, OD-004, OD-005, OD-006).

### Phase 10 — Post-launch

**Goal:** Operate, learn, and improve continuously.

| Cadence | Task |
|---|---|
| First 2 weeks: every 1–2 days | Developer reviews AI sessions (thumbs down, fallback, guardrail flags, no-match, no-click, purchase-attributed); add failing cases to eval set; prompt/tag fixes; monitor fallback rate, p95 latency, cost |
| Weekly | Search insights review (top, zero-result, low-click) → synonyms/tags/inventory; conversion funnel review; error budget review; docs/CHANGELOG updates |
| Monthly | Cost review (LLM, hosting, Razorpay, Shiprocket); eval gate re-run after any prompt/model change; backup restore spot-check; open-decisions review |
| Month 1–2 | Paid LLM provider selection via frozen-dataset comparison (OpenAI / Anthropic / Gemini vs Groq) on accuracy, latency, cost — switch via config with eval comparison (OD-001 / OD-T01) |
| Ongoing | Roadmap candidates from deferred items: saved recommendations, PDP-embedded AI, multi-role staff, Hinglish replies, compare with AI, Meilisearch if catalog > ~10k SKUs, native MFA, wallet/EMI, loyalty |

**Exit criteria:** review cadence operating; paid-provider decision made with evidence; first post-launch eval run recorded.

## 6. Cross-phase schedule (concise)

| Concern | When |
|---|---|
| Docs + STATE + CHANGELOG updates | Every phase/PR |
| RBAC + audit for admin actions | Built with each admin feature (Phases 2/3 minimal, full in Phase 7) |
| Rate limits | Added with each public route (search Phase 3, checkout Phase 4, AI Phase 5) |
| Emails | Phase 4 (order/payment), Phase 6 (invoice link), Phase 7 (shipped/delivered/refund/return/invite) |
| Analytics events | Phase 4 baseline; full funnel + consent Phase 9 |
| SEO | Phase 2 baseline; audit Phase 9 |
| Security | Continuous; formal review Phase 9 |
| Eval datasets | AI `evals/` Phase 1 spike → Phase 5 dataset v1 → Phase 8 v2 → Phase 10 ongoing; `evals/search/` Phase 3 |
| Project-local skills | Install at phase start only; record in `AI_WORKFLOW.md` |

## 7. Milestones and gates

| Milestone | After phase | Gate |
|---|---|---|
| M0 Docs approved | 0 | Owner approval; no Phase 1 blockers |
| M1 Skeleton live | 1 | Staging storefront ↔ Medusa ↔ Neon ↔ R2; CI; spike report |
| M2 Catalog browsable | 2 | 25+ SKUs; use-case nav; PLP/PDP; CSV import |
| M3 Search works | 3 | 20-query eval passes; enrichment pipeline live |
| M4 Orders work | 4 | Razorpay test + COD orders complete on staging with emails; idempotent webhooks |
| M5 AI gate passes | 5 | All `AI_SPEC.md` §12.2 thresholds met on staging |
| M6 Customer self-service | 6 | Auth, orders, invoice PDF, cancel/return requests |
| M7 Back office operational | 7 | RBAC enforced + audit; COD/refund/shipment/remittance flows |
| M8 Improvement loop | 8 | Session explorer + eval export in < 2 min; kill switch/provider switch live |
| M9 Launch approved | 9 | SC-001…SC-008 evidenced; owner go-live sign-off |
| M10 Operating | 10 | Review cadence + paid LLM decision |

**Launch-blocking gates (cannot be waived):** AI eval gate (M5, re-verified at M9); RBAC server-side enforcement + audit (M7); idempotent payment webhooks (M4); security P0/P1 = 0 (M9); GST invoice sign-off by CA (M6/M9).

## 8. Critical path and parallel opportunities

- **Critical path:** 0 → 1 → 2 → 3 → 5 → 8 → 9 (AI path) and 0 → 1 → 2 → 4 → 7 → 9 (commerce path). Phase 5 also needs Phase 4's cart metadata hooks for attribution; if not ready, stub the metadata until Phase 4 completes.
- **Parallelizable:** Phase 6 can run in parallel with Phase 7 after Phase 4 (different surfaces); Phase 3 and Phase 4 can overlap after Phase 2 (search vs cart); Phase 8 admin UI can start once Phase 5 logging schema is stable.
- **Hard dependencies to resolve early:** OD-T04 Razorpay provider (Phase 4 start), OD-T02 embeddings (Phase 3 start), OD-002/OD-004 GST + legal entity (before Phase 6 invoice generation), OD-005 COD policy (Phase 4), OD-AI04 rating process (before Phase 5 eval gate run), OD-AU01 Medusa RBAC approach (Phase 7 start).

## 9. Risks and mitigations (phase view)

| Risk | Phase | Mitigation |
|---|---|---|
| Medusa v2 custom module/route API differs from assumptions | 1, 4, 7 | Verify at Phase 1 scaffold; keep custom code in our modules; budget 1–2 days per OD-X item |
| Razorpay provider not v2-ready | 4 | Trial plugin in Phase 1/4; custom provider module fallback budgeted (R-003) |
| Groq free-tier limits/latency | 1, 5 | Spike in Phase 1; daily caps + fallback; paid provider switch ready |
| Embedding provider TBD delays search | 3 | Pick candidate in Phase 1 spike; abstraction allows swap; keyword+trigram still work |
| Poor catalog data breaks AI/search | 2, 3, 5 | Enrichment pipeline, CSV validation, quality dashboard, seed quality bar, tag review |
| GST/legal ambiguity blocks invoicing | 6, 9 | Start CA conversation in Phase 0/1; invoice schema supports both tax methods; OD-002/OD-004 tracked |
| Admin scope creep (building a separate admin app) | 7 | Prefer Medusa admin extensions + custom routes; defer custom screens to minimum required |
| Timeline slips from single-dev capacity | all | Phases independently shippable; owner confirms timeline (OD-IP01); cut post-MVP items first |
| Staging/prod leakage (test data, keys, indexing) | all | Separate Neon branches, test keys on staging, noindex, Cloudflare Access, env separation |

## 10. Open decisions

| ID | Decision | Notes |
|---|---|---|
| OD-IP01 | Team capacity and target launch date | Owner to confirm; ties `PRD.md` OD-008 |
| OD-IP02 | Admin UI approach: Medusa admin extensions vs separate custom admin front end | Proposed: extend Medusa admin + custom routes for operational screens; decide Phase 1/7 |
| OD-IP03 | Whether to overlap Phase 3/4 or Phase 6/7 | Depends on capacity; default sequential |
| OD-IP04 | Soft launch vs full public launch | Proposed: invite-only/soft launch for first AI review cycle, then public |
| OD-IP05 | Phase gate sign-off format | Proposed: short demo recording + checklist in `STATE.md` |
| OD-IP06 | Minimum launch catalog size and mix | Proposed: 25+ SKUs covering Gaming/Student/Business/Creator/lightweight across price bands |

## 11. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Implementation plan drafted: principles, definition of done, phases 0–10 with tasks/exit criteria/decisions/skills, milestones, critical path, risks, open decisions |
