# DOCUMENT REGISTRY: Klarone

**Status:** Living
**Last updated:** 2027-01-02

## 1. Purpose

Single index of Klarone's source-of-truth documents: what each owns, its current status, and where template topics that do not have a standalone doc are covered.

- **Doc statuses:** `Approved` (owner sign-off — all 13 content specs approved 2026-12-22), `Living` (continuously updated: README, RULES, AI_WORKFLOW, DOCUMENT_REGISTRY, STATE, CHANGELOG, `evals/README.md`). Use `Draft` for new docs awaiting sign-off.
- **Open decisions** are tracked inside the owning doc (IDs `OD-*`), not here.
- **Rule:** if behaviour changes, update the owning doc in the same PR (`RULES.md`).

## 2. Source-of-truth documents

### Root

| Document | Status | Version | Purpose |
|---|---|---|---|
| `README.md` | Living | — | Project overview, current phase, approved stack, docs map, how to navigate |
| `RULES.md` | Living | — | Non-negotiable constraints, doc standards, security/privacy rules, source-of-truth links |
| `AI_WORKFLOW.md` | Living | — | Agent start-of-task steps, doc-update rules, project-local skills policy and planned skills |
| `evals/README.md` | Living | — | AI/search evaluation folder layout, dataset/prompt rules, launch-gate summary |

### `docs/` — product and delivery

| Document | Status | Version | Owns |
|---|---|---|---|
| `docs/PRD.md` | Approved | 0.1 | Problem, personas, MVP scope, FR/NFR/BR/SC IDs, risks, business open decisions |
| `docs/USER_FLOWS.md` | Approved | 0.1 | Actors, 12 journeys (J-01…J-12), permission matrix, notification/failure matrices |
| `docs/UI_UX_SPEC.md` | Approved | 0.1 | Wellina-inspired design direction, verified tokens/layout, screen inventory, home blueprint, component/micro-interaction/a11y/loading/error specs |
| `docs/IMPLEMENTATION_PLAN.md` | Approved | 0.1 | Phases 0–10, tasks, deliverables, exit criteria, skills per phase, milestones M0–M10, critical path, risks |
| `docs/TEST_PLAN.md` | Approved | 0.1 | Test levels/tools, suites (unit/integration/E2E/permission/payment/search/AI-eval/non-functional), CI gates, environments, exit criteria |
| `docs/STATE.md` | Living | — | Current reality: what exists, in progress, blockers/risks, next steps |
| `docs/CHANGELOG.md` | Living | — | History of doc/code/architecture/behaviour changes |

### `docs/` — architecture, data, contracts

| Document | Status | Version | Owns |
|---|---|---|---|
| `docs/TECH_STACK.md` | Approved | 0.4 | Approved stack inventory, costs/free-tier limits, decisions D-01…D-13, tech open decisions |
| `docs/TECH_SPEC.md` | Approved | 0.3 | System context, component ownership, repo layout, environments/deploy flow, data flows, webhook table, ADRs AD-01…AD-10, architecture open decisions |
| `docs/DATABASE_SCHEMA.md` | Approved | 0.4 | Medusa core usage, custom modules (`refurb`, `search` as module key `search_custom`, `ai`, `access`, `ops`, `platform`), tables, indexes, access, retention, migrations, data open decisions |
| `docs/API_SPEC.md` | Approved | 0.3 | Conventions, auth model, Medusa core routes used, custom store/admin routes, AI stream contract, webhooks, error catalogue, rate limits, API open decisions |
| `docs/AUTHORIZATION_SPEC.md` | Approved | 0.2 | 7 staff roles, 40-key permission catalogue, role→permission matrix, non-staff scopes, enforcement architecture, staff lifecycle, audit log, permission tests |
| `docs/PAYMENT_SPEC.md` | Approved | 0.1 | Razorpay + COD methods, checkout flow, payment/COD state machines, webhooks/idempotency, refunds matrix, COD remittance/RTO, GST invoice + credit notes, reconciliation, go-live checklist |
| `docs/SEARCH_SPEC.md` | Approved | 0.1 | Plain-language query understanding, hybrid retrieval + RRF, facets, zero-result handling, enrichment pipeline, synonyms, search insights, search eval |
| `docs/AI_SPEC.md` | Approved (core, launch-blocking) | 0.2 | AI turn pipeline, discovery-first requirement capture, deterministic candidate engine, LLM ranking/explanation, guardrails, fallback/kill switch, logging/privacy, improvement loop, eval gate, cost caps |

### Cross-doc open-decision index

Open decisions are owned by one doc and cross-referenced where they tie:

| Topic | Owning ID | Ties |
|---|---|---|
| Paid LLM provider after month 1 | `TECH_STACK.md` OD-T01 | `PRD.md` OD-001, `AI_SPEC.md` OD-AI09 |
| Embeddings provider at launch | `TECH_STACK.md` OD-T02 | `TECH_SPEC.md` OD-X03, `DATABASE_SCHEMA.md` OD-D01, `SEARCH_SPEC.md` OD-S01 |
| Razorpay provider on Medusa v2 | `TECH_STACK.md` OD-T04 | `PAYMENT_SPEC.md` OD-P03 |
| COD refunds (RazorpayX vs manual) | `TECH_STACK.md` OD-T05 | `PAYMENT_SPEC.md` OD-P09 |
| Backend host (Railway vs Fly.io) | `TECH_STACK.md` OD-T06 | `TECH_SPEC.md` OD-X07 |
| Domain / legal brand name | `PRD.md` OD-006 | `TECH_STACK.md` OD-T07 |
| Brand assets (logo, font licensing, token tweaks) | `UI_UX_SPEC.md` OD-U01 | `PRD.md` OD-007, `TECH_STACK.md` OD-T08 |
| GST rate / margin scheme / invoice timing | `PRD.md` OD-002 | `PAYMENT_SPEC.md` OD-P05 |
| COD cap / fee / return window / warranty | `PRD.md` OD-005 | `PAYMENT_SPEC.md` OD-P01, OD-P07 |
| AI streaming approach | `AI_SPEC.md` OD-AI01 | `API_SPEC.md` OD-A08 |
| AI session/log retention | `AI_SPEC.md` OD-AI05 | `TECH_SPEC.md` OD-X05 |
| Audit retention / tamper evidence | `DATABASE_SCHEMA.md` OD-D05 | `AUTHORIZATION_SPEC.md` OD-AU06 |
| Medusa v2 RBAC approach | `AUTHORIZATION_SPEC.md` OD-AU01 (resolved: custom middleware + central route table) | `TECH_SPEC.md` §7.8 |
| Eval export delivery | `API_SPEC.md` OD-A05 | `AI_SPEC.md` §10.4 |
| Launch date | `PRD.md` OD-008 | `IMPLEMENTATION_PLAN.md` OD-IP01 |

## 3. Template topics not split into standalone docs (MVP)

Klarone intentionally keeps the doc set lean (19 core files + `evals/README.md`). Template docs that are not standalone yet are covered inside existing specs; split them out only when the content outgrows the owner doc.

| Template doc | Where covered now | Split when |
|---|---|---|
| `SECURITY.md` | `TECH_SPEC.md` §9.1, `AUTHORIZATION_SPEC.md` §7–10, `PAYMENT_SPEC.md` §10, `API_SPEC.md` §3/§8/§10, `TEST_PLAN.md` T-N-04 | External pen test or compliance review needs a dedicated threat model |
| `INTEGRATIONS.md` | `TECH_SPEC.md` §8, `API_SPEC.md` §8, `PAYMENT_SPEC.md` §6/§7, `TECH_STACK.md` | More than ~5 integrations or credential rotation runbook needed |
| `NOTIFICATION_SPEC.md` | `USER_FLOWS.md` notification table, `PAYMENT_SPEC.md` §6/§8, `IMPLEMENTATION_PLAN.md` §6 | SMS/push or template management grows |
| `AI_EVALUATION.md` | `AI_SPEC.md` §10.5/§12, `evals/README.md`, `TEST_PLAN.md` §5.7 | Eval datasets/prompts need their own versioned doc |
| `ANALYTICS_SPEC.md` | `PRD.md` FR-060, `TECH_SPEC.md` §9.2, `IMPLEMENTATION_PLAN.md` Phase 4/9, `UI_UX_SPEC.md` (consent) | Event taxonomy grows beyond MVP funnel |
| `CACHING_SPEC.md` | `TECH_SPEC.md` §9.3, `SEARCH_SPEC.md` §10, `AI_SPEC.md` §9 | Multiple cache layers with complex invalidation |
| `FILE_STORAGE_SPEC.md` | `TECH_SPEC.md` §8, `DATABASE_SCHEMA.md` (object keys), `API_SPEC.md` §5.3 | User uploads beyond return photos |
| `PRICING_SPEC.md` | `PRD.md` BR-002/BR-003, `PAYMENT_SPEC.md` §4–5/§9 | Coupons/EMI/loyalty pricing rules become complex |
| `DEPLOYMENT.md` / `RELEASE_PROCESS.md` | `TECH_SPEC.md` §6, `IMPLEMENTATION_PLAN.md` §2/§6, `TEST_PLAN.md` §6 | Multi-service deploy runbook needed |
| `ENVIRONMENT_VARIABLES.md` | `.env.example` (Phase 1) + `TECH_SPEC.md` §6.1 | Env count grows; create in Phase 1 |
| `RUNBOOK.md` | `IMPLEMENTATION_PLAN.md` Phase 9 runbooks list, `PAYMENT_SPEC.md` §10 | Phase 9 — create with incident runbooks |
| `MONITORING_AND_ALERTING.md` | `TECH_SPEC.md` §9.2, `TEST_PLAN.md` T-N-09 | Phase 9 — create if alert matrix outgrows spec |
| `BACKUP_AND_RECOVERY.md` | `TECH_SPEC.md` §9.7, `DATABASE_SCHEMA.md` §9, `TEST_PLAN.md` T-N-07 | Phase 9 — create with restore drill evidence |
| `REPORTING_SPEC.md` | `API_SPEC.md` §7.5, `AUTHORIZATION_SPEC.md` (`insights.*`) | Finance/CA reporting needs dedicated spec |

**Not applicable to Klarone MVP:** multi-tenancy, realtime, booking/scheduling, subscriptions, workflow automation (beyond Medusa workflows), mobile/desktop/browser-extension apps, IoT/embedded, device firmware, service mesh.

## 4. Maintenance rules

- Update `STATE.md` and `CHANGELOG.md` after every meaningful doc or code change.
- Update the owning spec whenever behaviour, data, API, permission, or stack changes; do not duplicate content across docs — link instead.
- When a doc moves from Draft → Approved, update its `Status:` line and this registry; record owner sign-off in `CHANGELOG.md`.
- If a new doc is added, register it here with owner, status, and purpose.

## 5. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Registry rewritten from template to actual Klarone doc set: statuses, versions, ownership, cross-doc open-decision index, folded template topics |
| 2026-12-22 | 0.2 | Owner approval pass: all 13 content specs moved Draft → Approved (sign-off recorded in `CHANGELOG.md`) |
| 2026-12-29 | 0.3 | Phase 5 sync: AI orchestration recorded as direct-fetch Groq adapter (no Vercel AI SDK dependency); `TECH_STACK.md` v0.4, `TECH_SPEC.md` v0.3, `AI_SPEC.md` v0.2 |
| 2027-01-02 | 0.4 | Phase 7 sync: `API_SPEC.md` v0.3, `DATABASE_SCHEMA.md` v0.4, `AUTHORIZATION_SPEC.md` v0.2; OD-AU01 resolved (custom RBAC middleware); Phase 7 local build recorded in `STATE.md`/`CHANGELOG.md`/`README.md` |
