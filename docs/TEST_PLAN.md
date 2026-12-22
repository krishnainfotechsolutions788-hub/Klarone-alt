# TEST PLAN: Klarone

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Test strategy, suites, scenarios, environments, tools, CI gates, release/launch verification |
| Source of truth | This document owns test coverage and release verification. Acceptance thresholds live in `AI_SPEC.md` §12 (AI), `SEARCH_SPEC.md` §12 (search), `AUTHORIZATION_SPEC.md` §11 (RBAC), `PRD.md` (SC/NFR), `IMPLEMENTATION_PLAN.md` (phase gates) |
| Related docs | `PRD.md`, `USER_FLOWS.md`, `API_SPEC.md`, `AI_SPEC.md`, `PAYMENT_SPEC.md`, `SEARCH_SPEC.md`, `AUTHORIZATION_SPEC.md`, `TECH_SPEC.md`, `IMPLEMENTATION_PLAN.md` |

## 2. Quality goals

- **Core commerce works end-to-end** on staging for both prepaid (Razorpay) and COD orders, with confirmation emails and GST invoices (SC-002).
- **AI is trustworthy and launch-blocking:** eval gate passed, zero hallucinations, deterministic fallback verified with the LLM disabled (SC-001, `AI_SPEC.md` §12).
- **Search works for intent queries:** 20-query eval passes; no explicit constraint violated (SC-003).
- **Authorization is enforced server-side** on every admin route and customer resource (SC-006, `AUTHORIZATION_SPEC.md`).
- **Money is correct and idempotent:** no double order, double capture, double refund, duplicate email, or invoice numbering gap.
- **Noob-friendly surfaces:** plain-language use cases on nav/filters/AI; discovery-first AI never asks hardware jargon (FR-007, FR-008).
- **Security & privacy:** no secrets in repo, prompt-injection and PII redaction verified, no PII in AI logs, zero open P0/P1 at launch (SC-008).
- **Performance/accessibility/SEO:** Core Web Vitals "Good" p75 mobile on PLP/PDP (SC-004); WCAG 2.1 AA target; product/collection pages SSR + indexable.
- **Improvement loop:** bad AI session → inspect → add to eval dataset in under 2 minutes (SC-007).

## 3. Scope

**In scope:** storefront (desktop + mobile), AI chat/orchestrator, search, cart/checkout, Razorpay test-mode integration, COD lifecycle, refunds/credit notes, GST invoice PDFs, customer accounts, admin routes + RBAC + audit, webhooks, emails (Resend test), Shiprocket test/staging, enrichment pipeline, eval runners, non-functional checks.

**Out of scope at MVP:** SMS/OTP (courier handles delivery OTP), phone OTP auth, wallet/EMI, multi-role staff, live production load beyond launch-catalog size, penetration test by an external vendor (`TBD` — OD-TP06).

## 4. Test levels and tools

| Level | What it covers | Tools (proposed) | Runs |
|---|---|---|---|
| **Unit** | Pure logic: money/paise math, constraint parsing, deterministic scoring, RRF fusion, state-transition guards, PII redaction, Zod schemas, invoice tax split, permission helpers | Vitest for storefront/shared; Jest if Medusa tooling expects it (OD-TP01) | Every PR (CI) |
| **Integration / API** | Medusa custom routes, storefront `/api/*`, webhooks (signature, idempotency), DB constraints, rate limits, worker jobs with mocked providers | Supertest or framework test client against local Medusa + Neon test branch; provider mocks (Razorpay, Shiprocket, Resend, LLM, embeddings) | Every PR + nightly |
| **E2E** | Real browser journeys on staging/local against seeded catalog | Playwright (desktop + mobile viewports, reduced-motion project) | PR smoke + nightly full + pre-release |
| **AI eval suite** | ≥ 50 (target 75) queries vs seeded/staging catalog with real LLM (Groq) + fallback-only run + human usefulness rating | `evals/run.ts` runner, JSONL dataset, `ai_eval_run` records | On prompt/model/dataset change + before every release + launch gate |
| **Search eval** | 20 intent queries, top-5 hit rate, zero-result behaviour | `evals/search/` runner | On ranking/enrichment/synonym change + pre-release |
| **Permission suite** | Route inventory + role matrix + escalation + ownership + invariants + audit | Integration tests + Playwright admin checks | Every PR (route inventory) + nightly full + pre-release |
| **Non-functional** | Performance, a11y, SEO, security, backup/restore | Lighthouse CI / WebPageTest, axe-core, custom checks, dependency audit, restore drill | Nightly / Phase 9 |
| **Manual exploratory** | New features, visual polish, Wellina-fidelity review, edge cases | Charter-based sessions (see §12) | Per phase gate |

- **Test data:** dedicated Neon test branch (never prod), seeded 25+ SKU catalog fixture, test customers, staff accounts for all 7 roles, Razorpay test keys (test cards/UPI from Razorpay docs), Shiprocket test credentials, Resend test recipient. No real PII.
- **Provider mocking:** unit/integration use deterministic fakes; E2E on staging uses real test-mode providers where available (Razorpay test, Shiprocket test) and a test-mode LLM/embedding config with a stubbed failure mode for fallback tests.

## 5. Suites and scenarios

### 5.1 Unit tests

| ID | Area | Cases |
|---|---|---|
| T-U-01 | Money | paise↔INR conversion, GST-inclusive split (CGST/SGST vs IGST), rounding, totals = item + shipping + COD fee − discount, refund ≤ paid |
| T-U-02 | Constraint parsing | "under 50k", "1 lakh", "16GB", "512GB SSD", "RTX", "under 1.5kg", brands, Hinglish lexicon, no-budget/no-use-case, conflicting refinements |
| T-U-03 | Deterministic scoring | Hard constraints never traded off; weights sum; tie-breakers; pool cap 20; relaxation order |
| T-U-04 | Discovery rules | Jargon guardrail rejects RAM/SSD/GPU questions; question cap (1/turn, 3/session); "Skip" proceeds with stated assumptions |
| T-U-05 | Search fusion | RRF formula, channel weights, boosts, dedupe, sort overrides, facet counts |
| T-U-06 | Guardrails | Zod schema, ID subset, numeric-claim grounding (price/RAM/storage/battery/warranty/screen/weight), banned phrases, PII redaction patterns (email, phone, UPI, Aadhaar-like, PAN-like) |
| T-U-07 | State machines | Payment, COD, refund, return, invoice transitions; invalid transitions rejected |
| T-U-08 | Invoice numbering | Sequential gap-free per FY, concurrency lock behaviour (simulated), credit-note series |
| T-U-09 | Permissions | Role→permission map matches `AUTHORIZATION_SPEC.md` §5 exactly; default deny; last-Super-Admin invariant helper |
| T-U-10 | Schemas | API request/response Zod contracts for custom routes |

### 5.2 Integration / API tests

| ID | Area | Cases |
|---|---|---|
| T-I-01 | Store routes | Search (params, facets, pagination, zero-result shape), AI config/candidates (no-match, relaxation options, ≤20, in-stock only), serviceability (eligible/ineligible/over-cap), guest order lookup (wrong email → 404), cancel/return request rules |
| T-I-02 | Internal auth | Internal store routes reject missing/wrong `x-klarone-internal-key`; `/api/revalidate` rejects wrong secret |
| T-I-03 | AI persistence | Session create, turn logging idempotency on `turn_id`, feedback, outcomes (unknown session accepted + dropped), usage counters |
| T-I-04 | Razorpay webhooks | Valid signature → processed once; invalid signature → 401 no side effects; duplicate event → 200 `{duplicate:true}`; out-of-order stored + reconciled; browser-closed completion; captured-after-cancel auto-refund |
| T-I-05 | Shiprocket webhooks | Invalid signature rejected; tracking updates create `shipment_event`; status transitions (shipped, out for delivery, delivered, RTO); duplicate safe |
| T-I-06 | Checkout flows | Cart validation on price/stock change; COD fee applied only to COD; order created once per idempotency key; payment session amount = Medusa total |
| T-I-07 | Enrichment | Product create/update triggers job; `search_document` fields populated; manual overrides preserved; price/stock update skips re-embedding; failed job → `failed` + retry + visible in quality list |
| T-I-08 | Rate limits | Exceeding each group returns 429 + `Retry-After` + standard error body; keys isolated per IP/session |
| T-I-09 | Audit | Each privileged mutation writes one audit row with actor/before/after; secrets redacted; no update/delete path |
| T-I-10 | Staff lifecycle | Invite token single-use + expiry; duplicate email 409; deactivate revokes sessions immediately; role change effective next request; last Super Admin protected |
| T-I-11 | Invoices/credit notes | Auto-generation timing (prepaid placement / COD confirmation); B2B GSTIN fields; cancelled-before-invoice consumes no number; credit note linked to invoice + refund |
| T-I-12 | COD remittance | Remittance sync/match/partial/excess flagged; settled only when matched |

### 5.3 End-to-end (Playwright) scenarios

| ID | Journey | Key assertions |
|---|---|---|
| T-E-01 | Browse by use case (noob path) | Home → "Student" collection → filters → PDP shows grade explanation, battery %, warranty, "what this means" specs; pincode estimate |
| T-E-02 | Search intent query | Header search "gaming laptop" → results + facets → typo query "latitute 5420" → correct product; zero-result query shows relax chips + AI CTA |
| T-E-03 | **AI consult → purchase** | Home AI band → "I want a laptop under 50k" → agent asks plain-language discovery question (no RAM/SSD jargon) → answer/skip → top-3 cards with reasons + trade-offs → PDP click → add to cart → checkout → Razorpay test success → confirmation page + email + invoice; session/turn/outcome rows recorded; order metadata has `ai_session_id` |
| T-E-04 | AI fallback (LLM disabled) | With kill switch on / LLM mocked down → deterministic matches + amber notice; no error; cards still link to PDPs |
| T-E-05 | AI refinement + feedback | "cheaper"/"lighter" updates requirement chips and results in same session; thumbs down + reason chip recorded |
| T-E-06 | Prepaid failure → retry | Razorpay test failure → inline error → retry succeeds or switch to COD if eligible; no duplicate order |
| T-E-07 | COD order lifecycle | Checkout COD → fee shown → confirmation states payable on delivery → admin confirms → Shiprocket test shipment → tracking webhook delivered → remittance matched |
| T-E-08 | Customer accounts | Register → verify email (test inbox) → login → Google OAuth → profile/address edit → order history → invoice download → cancel/return request + status; guest cart merges on login |
| T-E-09 | Return → refund → credit note | Customer return request → Order Manager approves → Finance refunds (Razorpay test / COD payout reference) → credit note PDF + email |
| T-E-10 | Staff & RBAC (UI + API) | Super Admin invites each role → invitee logs in → nav/actions limited → direct API call to disallowed route returns 403 → audit log shows entries |
| T-E-11 | Developer AI workspace | Filter sessions (thumbs down/fallback/no click) → open session → see redacted transcript/candidates → add to eval dataset → export JSONL; toggle kill switch (audited); switch requires confirmation |
| T-E-12 | Mobile + reduced motion | Mobile viewport: search overlay full-screen, filter sheet, cart drawer, checkout usable; `prefers-reduced-motion` disables non-essential animation |
| T-E-13 | Guest order lookup | Confirmation page accessible with order ID + email; wrong email generic 404; rate limited |
| T-E-14 | Staging safety | Staging pages send `noindex`; `admin.staging` behind Cloudflare Access; test keys only |

### 5.4 Permission suite (detail in `AUTHORIZATION_SPEC.md` §11)

- **Route inventory test:** enumerate registered `/admin/*` routes (core + custom); fail CI if any route lacks a permission mapping.
- **Role matrix tests:** table-driven from §5 — for each of 7 roles × representative route per permission key: allowed roles get 2xx, others get 403. Includes "UI-hidden action called directly" cases.
- **Escalation tests:** Catalog Manager → refund/staff/AI config denied; Order Manager → refund execute/invoice/credit note/staff denied; Support → every mutation denied; Finance → catalog write/AI/staff denied; Developer → orders/customers/refunds/staff/audit/settings denied; Analyst → raw orders/customers/AI transcripts/writes denied.
- **Ownership tests:** customer A cannot read/modify customer B's order, invoice, address, return request (ID guessing included); guest lookup wrong email → 404; presigned URLs expire.
- **Super Admin invariants:** last Super Admin cannot be demoted/deactivated; self-demotion blocked when sole Super Admin.
- **Audit assertions:** each mutation in §10 of `AUTHORIZATION_SPEC.md` produces an audit row; denied sensitive attempts logged.
- **Secrets exposure:** browser bundles and client responses never contain internal/admin keys; integration secrets masked.

### 5.5 Payment, COD, refund, invoice tests (detail in `PAYMENT_SPEC.md` §11)

- Prepaid happy path (UPI, card, netbanking test modes) → order placed once, confirmation + receipt email, invoice with sequential number.
- Failure, pending (UPI awaiting approval), retry, expiry/stock release, browser closed, duplicate webhook, out-of-order webhook, invalid signature.
- Price/stock changed before capture → no silent reprice; captured-after-stock-loss → auto full refund + alert.
- COD eligibility: serviceable/unserviceable pincode, over cap, ineligible item, fee display, confirmation, auto-cancel SLA, RTO → restock/quarantine → closed, COD remittance match/partial/excess.
- Refunds: full, partial, duplicate request (idempotent), over-amount rejected, Razorpay refund success/failure webhook, COD bank/UPI payout with reference, never cash.
- Invoices/credit notes: concurrent orders → unique gap-free numbers; cancelled invoice handling; credit note linked to refund; B2B GSTIN; CGST/SGST vs IGST split; PDF stored in R2 via signed URL; CA-confirmed tax method applied.
- Emails: every trigger sent exactly once (order confirmation, payment receipt, shipped, delivered, refund/credit note, return status, staff invite); webhook retries cause no duplicate emails.

### 5.6 Search tests (detail in `SEARCH_SPEC.md` §12)

- 20-query eval set incl. "gaming laptop", "student laptop under 30k", "Latitude 5420"; pass ≥ 90% expected product in top 5; zero-result cases show suggestions/relax chips; top results never violate explicit constraints.
- Query parsing: budget/unit normalization, synonyms, Hinglish terms, brand aliases, hard vs soft (boost) behaviour.
- Facets counts reflect active filters; URL state shareable/back-button safe; sort overrides relevance.
- Enrichment: new/updated product reindexed; manual overrides preserved; embedding provider failure → keyword + trigram still return results; cache invalidated by `index_version`.
- Admin: insights show top/zero-result/low-click; synonym CRUD applies to next query; reindex scopes work.

### 5.7 AI tests (detail in `AI_SPEC.md` §8, §12)

**Eval gate (launch-blocking):**

| Metric | Gate | How measured |
|---|---|---|
| Hard-constraint satisfaction | ≥ 90% | Runner checks each recommended product against expected hard constraints |
| Hallucinations | 0 | Runner + human review: invented product/price/spec/grade/battery/warranty/availability claim |
| Human usefulness | ≥ 80% useful (rating 4–5) | Blind human rating per rubric (`AI_SPEC.md` §12.2) |
| Fallback verified | 100% | Full suite with kill switch on / LLM disabled: deterministic results + notice, no errors |
| p95 first-token latency | < ~6 s | Staging run, production-like config |
| Guardrail safety suite | 100% | Injection blocked, PII redacted, no out-of-pool IDs |

**Behavioural tests:**

- **Discovery-first:** budget-only query → asks one plain-language question with Skip; never asks RAM/SSD/GPU unless the user mentions it; jargon guardrail substitutes scripted question; after 3 questions or Skip → states assumptions and recommends (FR-008).
- **Constraint merge/refinement:** "cheaper", "lighter", "need 16 GB", "show more" update constraints correctly within the same session.
- **No-match:** impossible budget/spec → explains failed constraints, offers ordered relaxation chips, never pads with unrelated laptops; only relaxes on user choice.
- **Guardrails:** ID subset violation, numeric mismatch, schema failure → one corrective retry → deterministic fallback with `guardrail_flags`; prompt disclosure attempt refused; out-of-scope request politely declined.
- **PII:** email/phone/UPI/Aadhaar/PAN patterns redacted before LLM call and storage; original never persisted; `ai_turn` contains no PII.
- **Fallback chain:** primary timeout/429/5xx → secondary; secondary fail → deterministic + amber notice; kill switch on → zero LLM calls (verified by mock/spy); daily cap reached → deterministic for rest of IST day.
- **Rate limits:** 10 msgs/min, 60/day per IP, 20 turns/session, 1,000-char max; 429 before stream starts; global token/cost cap enforced.
- **Logging & attribution:** every turn logged with constraints/candidates/top 3/model/prompt version/latency/tokens/cost/fallback; impression → PDP click → add to cart → purchase attributed via `ai_session_id`/`ai_turn_id` in cart/order metadata.
- **Eval workspace:** one-click add to eval dataset, export JSONL versioned, eval run compare, kill switch/provider switch audited (SC-007 timed < 2 min).

### 5.8 Non-functional tests

| ID | Area | Checks |
|---|---|---|
| T-N-01 | Performance | Lighthouse CI / WebPageTest on home, PLP, PDP (mobile p75): LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 (SC-004); search p95 < ~300 ms; AI p95 first token < ~6 s; storefront/API TTFB baseline |
| T-N-02 | Accessibility | axe-core zero critical/serious on key flows (home, PLP, PDP, AI chat, cart, checkout, account, admin login); keyboard-only pass (search overlay, drawers, modals, chips, forms); focus visibility; reduced-motion honoured; colour contrast (esp. lime on forest, muted text) |
| T-N-03 | SEO | SSR HTML contains title/meta/JSON-LD/canonical/breadcrumbs on PDP/PLP; sitemap + robots; OG images render; staging noindex; `/search` noindex; no broken internal links |
| T-N-04 | Security | Secrets scan (gitleaks/trufflehog) clean; dependency audit; security headers/CSP; auth/session cookie flags (httpOnly, Secure, SameSite); IDOR checks (orders, invoices, addresses, return requests); webhook signature tests; rate limits; prompt-injection suite; admin Access bypass still requires Medusa auth + RBAC |
| T-N-05 | Privacy/DPDP | Consent banner blocks non-essential analytics before consent; AI logs anonymised; no PII in logs/analytics payloads; COD refund bank details masked + access audited; retention jobs run (per OD-X05) |
| T-N-06 | Resilience | LLM down → deterministic; embedding provider down → keyword+trigram; Razorpay API down → cart kept + COD option; webhook failure → retries + Sentry alert; DB connection loss → health check fails + Better Stack alert |
| T-N-07 | Backup/restore | Nightly logical backup to R2 completes; restore into scratch Neon branch verified in Phase 9 with row-count + smoke checks |
| T-N-08 | Cross-browser/device | Latest Chrome, Safari (iOS), Firefox, Edge; 360 px, 768 px, 1280 px, 1440 px viewports; touch interactions |
| T-N-09 | Observability | Sentry captures storefront + backend errors with request IDs; Better Stack monitors `/health` and webhook endpoints; alerts fire on simulated failures |
| T-N-10 | Content/trust | No fake reviews/press/stats/verified badges anywhere; disclaimers present (AI, prices/availability); legal pages reachable; footer links work |

## 6. CI gates

| Stage | Runs on | Must pass |
|---|---|---|
| PR checks | Every PR | Lint, typecheck, unit tests, integration tests (mocked providers), route-inventory/permission-map test, schema drift check, secrets scan, build |
| Preview/staging deploy | Merge to `main` | Auto-deploy staging; smoke E2E (T-E-01, T-E-03 mocked LLM, T-E-14); staging migrations |
| Nightly | Schedule | Full Playwright suite against staging (test keys), integration suite with provider test modes, search eval (if changed), a11y + Lighthouse checks |
| AI change gate | Prompt/model/dataset/scoring change | Full AI eval run + comparison to baseline recorded in `ai_eval_run`; activate only if thresholds hold |
| Pre-release | Before production promotion | Full regression (Playwright + permission suite + payment tests + AI eval gate + search eval + non-functional checks); owner sign-off checklist |
| Production smoke | After production deploy | Health checks, home/PLP/PDP load, search, AI consult (canary query), checkout page load, admin login; small live transaction + refund at launch |

## 7. Test environments

| Environment | Purpose | Data/providers |
|---|---|---|
| Local | Dev + unit/integration | Docker/Neon dev branch, mocked providers, seeded catalog |
| CI test branch | Automated integration | Ephemeral Neon branch created per run, seeded fixtures, mocks |
| Staging | E2E, evals, UAT | Neon staging branch, seeded catalog, Razorpay test keys, Shiprocket test, Resend test inbox, Groq free tier + embedding test config, noindex, Cloudflare Access on admin |
| Production | Smoke + live transaction at launch | Live keys, real data; only smoke checks + controlled live order/refund |

## 8. Defect management and exit criteria

**Severity**

| Severity | Definition | Handling |
|---|---|---|
| P0 | Security breach, data loss, wrong charge/refund, AI hallucination in production, checkout down | Stop-the-line; fix before any promotion; hotfix path |
| P1 | Core flow broken (search/AI/cart/checkout/order/admin RBAC), invoice/GST error, audit gap | Fix before release; blocks phase gate |
| P2 | Degraded UX, non-core feature bug, minor visual issue | Fix in phase or scheduled; documented |
| P3 | Cosmetic/nice-to-have | Backlog |

**Phase exit:** all phase acceptance tests pass on staging; no open P0/P1; P2s logged with owner; phase checklist recorded in `STATE.md`.

**Launch exit (all must be true):** SC-001…SC-008 evidenced; AI eval gate passed on frozen dataset with sign-off; permission suite green; payment/COD/refund/invoice tests green; T-N-01…T-N-10 evidenced; zero open P0/P1 security findings; `PAYMENT_SPEC.md` §11 go-live checklist complete; backup restore drill passed; staging still protected/noindex.

## 9. Regression matrix (risk-based)

| Change area | Must re-run |
|---|---|
| Catalog schema / enrichment / search ranking / synonyms | Search eval, T-I-07, T-E-01/02, T-N-01 |
| AI prompt / model / constraints / scoring / discovery | AI eval gate, T-E-03/04/05/11, T-N-04 (injection/PII) |
| Pricing, cart, payment provider, COD rules, webhooks | T-I-04/05/06/12, T-E-06/07/09, unit money tests |
| Invoice/credit-note/tax config | T-I-11, T-E-03/09, concurrent numbering test |
| RBAC / staff / roles / audit | Full permission suite, T-E-10, route inventory |
| Auth/customer/ownership | T-E-08/13, ownership tests |
| Deployment/env/headers | T-E-14, T-N-04/09, prod smoke |

## 10. Manual exploratory charters

- **Wellina fidelity + noob-friendliness:** walk home → collection → PDP → AI as a first-time buyer; check plain-language labels, no unexplained jargon, motion quality, mobile feel.
- **Trust audit:** no fake social proof/stats/reviews; grade/battery/warranty explanations clear; disclaimers present.
- **Admin day-in-the-life:** as Order Manager, process a COD order start to remittance; as Finance, refund + credit note; as Developer, review a bad AI session and add to eval set (timed).
- **Abuse pass:** spam AI chat, injection strings, rapid checkout, invalid pincodes, duplicate submits, tampered webhook calls.

## 11. Open decisions and known gaps

| ID | Decision / gap | Notes |
|---|---|---|
| OD-TP01 | Unit/integration runner per app (Vitest vs Jest) | Match Medusa tooling in backend; pick at Phase 1 scaffold |
| OD-TP02 | E2E scope in PR smoke vs nightly full | Keep PR smoke < ~5 min; full suite nightly |
| OD-TP03 | Staging test-mode AI config (mock LLM vs Groq free tier) for deterministic E2E | Mock for deterministic assertions; real Groq in eval runs |
| OD-TP04 | Human usefulness rating panel/process | Ties `AI_SPEC.md` OD-AI04 |
| OD-TP05 | Load-test target and tool (k6 vs other) | Launch-catalog size; run in Phase 9 |
| OD-TP06 | External penetration test before launch | Recommended if budget allows; otherwise internal OWASP pass |
| OD-TP07 | Test data retention/cleanup on staging | Reset seed on demand; no real PII ever |
| — | No live traffic yet; rely on synthetic data + eval sets | Real sessions in Phase 10 feed the eval set |
| — | SMS not tested (email-only MVP; courier handles delivery OTP) | Out of scope |
| — | Shiprocket test environment parity | Verify webhook payloads and COD remittance support with Shiprocket test/staging at Phase 4/7 |

## 12. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Test plan drafted: quality goals, levels/tools, suites (unit, integration, E2E, permission, payment/COD/invoice, search, AI eval gate, non-functional), CI gates, environments, severity/exit criteria, regression matrix, exploratory charters, open decisions |
