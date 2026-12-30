# TECH SPEC: Klarone

**Status:** Approved
**Version:** 0.3
**Last updated:** 2026-12-29

## 1. Document status

| Field | Value |
|---|---|
| Purpose | System architecture: components, boundaries, data flows, runtime topology, cross-cutting concerns, and deployment |
| Source of truth | This document owns architecture and component interactions. `TECH_STACK.md` owns technology choices; `DATABASE_SCHEMA.md` owns data model; `API_SPEC.md` owns endpoint contracts |
| Related docs | `PRD.md`, `USER_FLOWS.md`, `UI_UX_SPEC.md`, `TECH_STACK.md`, `DATABASE_SCHEMA.md`, `API_SPEC.md`, `AI_SPEC.md`, `PAYMENT_SPEC.md`, `SEARCH_SPEC.md`, `AUTHORIZATION_SPEC.md` |

## 2. Architecture goals and constraints

- **SEO-first storefront:** product and category pages are server-rendered (SSR/ISR) with metadata and JSON-LD (FR-062).
- **One commerce source of truth:** Medusa v2 owns catalog, variants, inventory, carts, orders, payments, fulfillment, customers, promotions, and custom modules (refurb fields, AI sessions, search index, audit log, staff roles).
- **AI as a bounded layer:** the LLM never queries the database and never invents products. Deterministic SQL filtering produces a candidate pool of ≤20 in-stock products; the LLM only ranks and explains the top 3 (FR-011, FR-013, BR-007).
- **Graceful degradation:** LLM outage/rate-limit falls back to deterministic results; payment and tracking webhooks are idempotent and retry-safe (NFR-006, FR-014, FR-026).
- **Single-region India:** Vercel Mumbai (`bom1`) + Medusa backend in Mumbai/Singapore + Neon in the closest region (NFR-010).
- **Security by default:** server-side authorization on every admin route, secrets only in platform env settings, no PII in prompts, webhook signature verification (NFR-004, NFR-005, FR-019, FR-048).
- **Boring, integrated tools:** Postgres handles search (no separate search engine at launch), Resend handles email, R2 handles media (see `TECH_STACK.md`).
- **Staging-first delivery:** `main` auto-deploys to staging; production promotion is a manual tag/approval.

## 3. System context

```mermaid
flowchart LR
    subgraph Client
        B["Browser / mobile web"]
        A["Staff browser (admin)"]
    end

    subgraph Vercel["Vercel Pro - Mumbai"]
        SF["Next.js Storefront (App Router)"]
        AI["AI Orchestrator route handler (/api/ai/*)"]
        RH["Revalidate / health routes"]
    end

    subgraph Backend["Railway or Fly.io - Medusa v2"]
        API["Medusa API (Store + Admin + custom routes)"]
        WK["Medusa Worker (jobs, subscribers)"]
        ADM["Medusa Admin + custom extensions"]
    end

    subgraph Data
        DB[("Neon Postgres")]
        RD[("Upstash Redis")]
        R2[("Cloudflare R2 + cdn.klarone.in")]
    end

    subgraph External
        RZ["Razorpay"]
        SR["Shiprocket"]
        RS["Resend"]
        LLM["Groq / fallback LLM"]
        EMB["Gemini embeddings"]
        OBS["Sentry / Better Stack / PostHog / GA4"]
    end

    B --> SF
    A -->|"Cloudflare Access"| ADM
    SF --> API
    SF --> AI
    AI --> API
    AI --> LLM
    API --> DB
    WK --> DB
    WK --> RD
    API --> RD
    API --> R2
    API -->|"payment sessions"| RZ
    RZ -->|"webhook /hooks/razorpay"| API
    API -->|"rates, shipments"| SR
    SR -->|"webhook /hooks/shiprocket"| API
    API --> RS
    WK --> RS
    WK --> EMB
    SF --> OBS
    API --> OBS
    API -->|"product updated -> revalidate"| RH
```

## 4. Components and responsibilities

| Component | Runtime | Owns | Does not own |
|---|---|---|---|
| **Storefront** (`apps/storefront`) | Next.js on Vercel | Home, PLP, search UI, PDP, compare, cart UI, checkout UI, account pages, AI chat UI, content/legal pages, SEO metadata, consent banner | Commerce state, pricing logic, payment capture, authorization decisions |
| **AI Orchestrator** (route handlers inside storefront) | Next.js Node runtime on Vercel | Rate limiting, requirement capture with the LLM, calling Medusa candidate endpoint, LLM ranking/explanation, guardrail validation, streaming response, session logging calls | Product data, stock/price truth, session storage, eval dataset |
| **Medusa API** (`apps/backend`) | Node server (Railway/Fly) | Catalog, variants, inventory, carts, orders, customers, promotions, fulfillment, payment sessions, custom modules (refurb fields, search index, AI sessions/config, audit log, staff roles), store/admin custom routes | Storefront rendering, LLM streaming |
| **Medusa Worker** | Node worker (same container/host as API) | Product enrichment pipeline, embeddings, email dispatch, GST invoice/credit note generation, Shiprocket sync, COD reminders, scheduled jobs | User-facing request path |
| **Medusa Admin + custom extensions** | Medusa admin (served by backend, `admin.klarone.in`) | Standard admin + refurb fields, CSV import, catalog quality, search insights, order ops, refunds/invoices, AI workspace, staff & roles, audit log, insights | — |
| **PostgreSQL (Neon)** | Managed | All persistent relational data, `tsvector`/`pg_trgm`/`pgvector` search indexes, Medusa tables, custom tables | Caches, files |
| **Upstash Redis** | Managed serverless | Medusa event/workflow backend, AI/search/checkout rate limits, short-lived caches (search results, pincode serviceability, kill-switch flag) | Durable data |
| **Cloudflare R2** | Managed | Product images, invoice PDFs, nightly DB dumps | — |
| **External services** | — | Razorpay (payments), Shiprocket (logistics), Resend (email), Groq/fallback LLM (ranking), Gemini (embeddings), Sentry/Better Stack/PostHog/GA4 (observability) | — |

## 5. Repository layout (proposed)

```
klarone3/
  apps/
    storefront/        Next.js App Router storefront + AI route handlers
    backend/           Medusa v2 app (src/modules, src/api, src/subscribers, src/workflows, src/admin)
  packages/
    shared/            Shared TypeScript types, Zod schemas, constants (error codes, enums)
  evals/               AI eval dataset (JSONL), eval runner, prompts under test
  docs/                Project documentation
  .github/workflows/   CI/CD pipelines
```

- **Status:** Approved — confirmed at Phase 1 scaffold (OD-X01 resolved): pnpm workspaces monorepo (`apps/storefront`, `apps/backend`, `packages/shared`, `evals/`).
- **Package manager:** `pnpm` workspaces (confirmed at scaffold, pnpm 12).
- **Shared contracts:** request/response schemas and enums live in `packages/shared` (`@klarone/shared`) and are imported by both apps where practical.

## 6. Deployment topology and environments

### 6.1 Environments

| Environment | Storefront | Backend / Admin | Database | Keys / data | Access |
|---|---|---|---|---|---|
| **Local** | `localhost:3000` | `localhost:9000` (API + admin) | Local Postgres via Docker **or** Neon dev branch | Test keys; seed data | Developer only |
| **Staging** | `staging.klarone.in` (Vercel preview/production alias) | `api.staging.klarone.in`, `admin.staging.klarone.in` | Neon **staging branch** | Razorpay/Shiprocket **test** keys; test Resend domain; seeded catalog | `noindex`, private; Cloudflare Access on admin; optional basic auth on staging storefront |
| **Production** | `klarone.in` / `www.klarone.in` | `api.klarone.in`, `admin.klarone.in` | Neon **production branch** | Live keys | Public storefront; admin behind Cloudflare Access + Medusa auth |

Other hostnames: `cdn.klarone.in` (R2 custom domain), `send.klarone.in` (Resend sending subdomain, SPF/DKIM/DMARC via Cloudflare DNS). Exact apex/`www` canonical is `TBD` with domain purchase (OD-T07).

### 6.2 Deployment flow (staging-first)

1. Feature branch → PR → GitHub Actions: lint, typecheck, unit tests, build, Medusa migration check.
2. Merge to protected `main` → auto-deploy **staging** (Vercel production deployment bound to `staging.klarone.in`; backend redeploy on Railway/Fly; run Medusa migrations against Neon staging branch; run smoke tests).
3. Staging verification (manual or automated smoke + AI eval when prompts/models change).
4. Manual promotion: create release tag / approve workflow → deploy same commit to **production**; run migrations on Neon production branch first; health checks; rollback by redeploying previous release.

### 6.3 Process model

- **Storefront:** Vercel serverless/Node runtime. Dynamic routes: cart, checkout, account, AI routes. Cached/ISR routes: home sections, PLP, PDP, content pages.
- **Backend:** two Node processes on Railway/Fly — Medusa API (HTTP) and Medusa Worker (jobs/events). Deployed from the same image/build, started with different commands (`medusa start` vs worker entry). Health endpoint checked by Better Stack.
- **Cron/scheduled jobs:** Medusa scheduled jobs in the worker (e.g., stale-cart cleanup, enrichment retries, COD confirmation reminders, nightly backup trigger). Platform cron if Medusa scheduling is insufficient (`TBD` in `IMPLEMENTATION_PLAN`).

## 7. Key data flows

### 7.1 Storefront read path (browse / PLP / PDP)

1. Browser requests a page on Vercel.
2. Next.js Server Component calls Medusa Store API with the publishable key (server-side SDK) for product/collection data; cached with Next `fetch` tags (`product:<id>`, `collection:<handle>`).
3. Images served from `cdn.klarone.in` through `next/image` (AVIF/WebP, responsive sizes).
4. When a product is created/updated/stock changes in Medusa, a subscriber calls the storefront revalidation route (`/api/revalidate` with shared secret) to expire the relevant tags; price/stock shown at checkout is always revalidated live.
5. Cart, checkout, account, and AI pages are always dynamic (no ISR).

### 7.2 Search flow

1. Browser → storefront `/search` or search overlay → Next.js calls Medusa custom store route `GET /store/search` (proxied server-side so caching/rate-limit apply).
2. Medusa runs the hybrid query against Postgres: `tsvector` full-text + `pg_trgm` fuzzy + `pgvector` semantic, fused (Reciprocal Rank Fusion), combined with structured filters (JSONB/GIN) and facets.
3. Results return product IDs with highlights/facets; the storefront renders cards from returned product data.
4. Popular query results cached in Upstash with short TTL; invalidated on product update (version key).
5. Zero-result queries are logged (anonymised) for the catalog quality dashboard.
6. **Detail:** `SEARCH_SPEC.md`.

### 7.3 AI recommendation flow

```mermaid
sequenceDiagram
    participant V as Visitor (browser)
    participant SF as Storefront AI UI
    participant AI as Next /api/ai/chat
    participant RD as Upstash Redis
    participant MD as Medusa custom routes
    participant DB as Neon Postgres
    participant LLM as Primary LLM (Groq) -> fallback

    V->>SF: Message / prompt chip
    SF->>AI: POST message + sessionId
    AI->>RD: Rate-limit check (per IP, daily cap) + kill-switch flag
    alt Kill switch ON or over cap
        AI->>MD: GET /store/ai/candidates (if requirements exist)
        AI-->>SF: Deterministic ranked list + notice
    else Normal path
        AI->>LLM: Extract structured requirements (budget, use, RAM, GPU, ...)
        LLM-->>AI: Structured JSON (validated with Zod)
        AI->>MD: POST /store/ai/candidates (constraints, internal key)
        MD->>DB: Deterministic SQL filter + rank (in-stock, <= 20)
        DB-->>MD: Candidate rows (real price/specs/grade)
        MD-->>AI: Candidates + filter summary
        alt No candidates
            AI-->>SF: Explain failed constraint + suggest relaxation
        else Candidates exist
            AI->>LLM: Rank + explain top 3 from candidate JSON only
            LLM-->>AI: Streamed text + structured ranking
            AI->>AI: Guardrail: IDs must be in pool; text stripped of unverified claims
            AI-->>SF: Stream explanation + top 3 cards (rendered from DB data)
            AI->>MD: Log session event (async): requirements, candidates, model, latency, tokens, fallback
        end
    end
    V->>SF: Click PDP / add to cart / feedback
    SF->>MD: Record outcome event (sessionId, productId, event)
```

- **Orchestration location:** Next.js route handlers using a direct-fetch Groq adapter (structured JSON extraction/ranking + streamed validated message; no Vercel AI SDK dependency). Medusa owns candidates, session records, config (kill switch, active prompt/model version), and outcome attribution.
- **Fallback chain:** primary model → secondary model (config) → deterministic ranked list with an "AI is busy" notice. Every step is bounded by timeout and error handling (`AI_SPEC.md`).
- **Grounding:** cards are rendered from candidate rows returned by Medusa, never from LLM-generated prices/specs. The LLM receives only anonymised requirements and public catalog fields (no customer PII).
- **Kill switch:** flag stored in Medusa config + cached in Upstash; toggleable in admin without deploy.
- **Logging:** session record, per-turn messages (redacted), extracted constraints, candidate IDs/scores, model/prompt version, latency, tokens, cost estimate, fallback flag, errors; outcome events linked by `sessionId`.
- **Detail:** `AI_SPEC.md`, `API_SPEC.md`.

### 7.4 Cart and checkout flow (Razorpay)

```mermaid
sequenceDiagram
    participant V as Visitor
    participant SF as Storefront
    participant MD as Medusa API
    participant SR as Shiprocket
    participant RZ as Razorpay
    participant WK as Medusa Worker
    participant RS as Resend

    V->>SF: Add to cart / checkout
    SF->>MD: Cart + address + pincode check
    MD->>SR: Serviceability / COD eligibility (cached in Redis)
    SR-->>MD: Serviceable, ETA, COD allowed
    MD-->>SF: Shipping options + COD option + totals
    V->>SF: Choose "Pay online" -> Place order
    SF->>MD: Complete cart / create payment session
    MD->>RZ: Create Razorpay order (server-side)
    RZ-->>SF: Checkout (UPI / cards / netbanking)
    V->>RZ: Pay
    RZ-->>MD: Webhook /hooks/razorpay (signature verified, idempotent)
    MD->>MD: Mark payment captured, place order, reserve stock
    MD->>WK: order.placed event
    WK->>RS: Order confirmation + payment receipt
    WK->>WK: Generate GST invoice PDF -> R2
    SF-->>V: Order confirmation page
```

- **Cart:** guest cart persists via Medusa cart ID stored in an httpOnly cookie; merged on login (FR-020).
- **Pincode serviceability and COD eligibility:** custom Medusa store route using Shiprocket + business rules (pincode, value cap, COD fee), cached in Redis per pincode/day.
- **Payment:** Razorpay order created server-side; browser never sets the amount. Webhook is the source of truth for capture; the return URL only triggers a status check.
- **Idempotency:** webhook event IDs stored with unique constraint; duplicate deliveries are acknowledged and ignored. Order placement is idempotent per cart/payment attempt (FR-026).
- **Stock:** reserved at order placement; released on cancellation, payment expiry, or failed COD confirmation (BR-006).
- **Detail:** `PAYMENT_SPEC.md`, `API_SPEC.md`.

### 7.5 COD flow

1. Checkout shows COD only when pincode is serviceable and order value ≤ cap; fee displayed before placement (BR-003).
2. Order placed in `COD pending confirmation`; confirmation email sent; high-value orders flagged for manual confirmation.
3. Order Manager confirms in admin → Shiprocket shipment created (label, pickup) → tracking webhook updates statuses (`shipped`, `delivered`, `RTO`).
4. Courier collects cash + fee and delivery OTP; Shiprocket remittance is reconciled in admin and marked settled (FR-025).
5. Unconfirmed orders auto-cancel after SLA and release stock.
6. **Detail:** `PAYMENT_SPEC.md`.

### 7.6 Enrichment and indexing pipeline

1. Product created/updated (admin UI, CSV import, or API) → emits product event.
2. Medusa worker subscriber enqueues an enrichment job.
3. Job normalizes specs (CPU family, RAM GB, storage GB/type, GPU class, screen, weight), derives use-case tags, generates a short search summary, writes `tsvector`, and calls the embeddings provider to store a `pgvector` embedding.
4. Writes search document/fields; bumps search index version in Redis; triggers storefront revalidation.
5. Catalog Manager reviews/edits tags and summary in admin; manual edits are preserved on re-index unless "regenerate" is chosen.
6. Failures retry with backoff; product remains a draft/flagged in catalog quality until enrichment succeeds.
7. **Detail:** `SEARCH_SPEC.md`, `DATABASE_SCHEMA.md`.

### 7.7 Webhooks

| Webhook | Receiver | Verification | Idempotency | Effects |
|---|---|---|---|---|
| Razorpay payment (`payment.captured`, `payment.failed`, `order.paid`, refund events) | Medusa `POST /hooks/razorpay` | HMAC signature over raw body with webhook secret | Unique event ID table | Capture/fail payment, place order, refund status, emails, invoice |
| Shiprocket tracking / order status | Medusa `POST /hooks/shiprocket` | Shared token/signature per Shiprocket docs (`TBD` at integration) | Event key or status+timestamp | Update fulfillment status, delivered/RTO transitions, emails |
| Medusa → storefront revalidation | Next `POST /api/revalidate` | Shared secret header | Idempotent tag revalidation | Expire ISR cache tags |

Webhook handlers must read the raw body, verify before parsing side effects, return 2xx quickly, and process heavy work (emails, invoices) in the worker.

### 7.8 Admin and RBAC request path

```mermaid
flowchart LR
    U["Staff browser"] --> CF["Cloudflare Access (admin.klarone.in)"]
    CF --> AD["Medusa Admin UI + custom extensions"]
    AD --> API["Medusa Admin API + custom routes"]
    API --> AUTH["Medusa session auth"]
    AUTH --> RBAC["RBAC policy middleware (role + resource + action)"]
    RBAC -->|allowed| H["Handler / workflow"]
    RBAC -->|denied| E["403 + audit log entry"]
    H --> AUD["Audit log (who, what, when, before/after)"]
```

- Every admin API route (Medusa core overrides where needed + all custom routes) passes through the RBAC middleware; UI hiding is convenience only (FR-048).
- Staff accounts are created by Super Admin invite only; roles are stored on the admin user and enforced server-side (`AUTHORIZATION_SPEC.md`).
- Sensitive actions (role change, price change, refund, order status change, kill switch, provider switch) are audited.
- Admin is protected by Cloudflare Access (email allowlist / SSO) in addition to Medusa auth.

## 8. Boundaries and integration ownership

| Concern | Owner | Notes |
|---|---|---|
| Product truth, price, stock | Medusa | Storefront never computes price/stock |
| Cart/order/payment state | Medusa | Webhooks update Medusa; storefront reads status |
| Customer identity/session | Medusa auth | Google OAuth configured through Medusa; no separate user DB |
| Search index & ranking | Medusa (Postgres) | Storefront only renders results/facets |
| AI candidates/sessions/config | Medusa custom module | AI orchestrator calls internal store routes |
| LLM prompting/streaming | Storefront AI route handlers | Direct-fetch Groq adapter; no DB access |
| Invoice numbering/PDF | Medusa worker/module | Stored in R2; downloaded via signed URL/proxy |
| Email templates | Medusa worker/notification module → Resend | Storefront never sends email |
| Images | R2 + `cdn.klarone.in` | Uploaded via Medusa admin/S3 provider |
| Analytics events | Storefront (client) + Medusa (server order events) | Joined via `sessionId`/order metadata; consent-gated |
| Auth decisions | Medusa RBAC middleware | Audit log in Medusa |
| Eval dataset/runs | `evals/` repo scripts + admin export | Eval runs are offline/CI, not runtime |

**Explicit boundaries:** storefront is Next.js only (no separate SPA); admin is Medusa admin + custom extensions; no mobile app, no marketplace, no multi-currency, no SMS at MVP.

## 9. Cross-cutting concerns

### 9.1 Security

- **Secrets:** stored only in Vercel/Railway/Fly/Cloudflare/GitHub env settings; `.env.example` lists names without values. Never committed; rotate on exposure.
- **Service-to-service:** storefront → Medusa internal endpoints (`/store/ai/candidates`, session logging, revalidate) use a server-only shared secret header; browser never receives it.
- **Authorization:** server-side RBAC on every admin route; customer routes scoped to the authenticated customer; carts/orders validated by ownership.
- **Input validation:** Zod schemas on all custom endpoints, webhooks, CSV imports, and AI structured outputs.
- **Webhooks:** raw-body signature verification; reject unsigned/invalid; replay protection via idempotency table.
- **Rate limiting:** Upstash per-IP limits on AI chat, search, checkout/pincode checks, login attempts; global daily AI token/cost cap; kill switch.
- **Prompt injection:** system prompt hardening, no tool access for the LLM beyond candidate JSON, output validation against candidate IDs, out-of-scope refusal; flagged sessions (`AI_SPEC.md`).
- **Privacy:** no PII in LLM inputs; redact phone/email patterns before logging; DPDP consent before non-essential analytics; retention policy in `PRD.md`/`AI_SPEC.md` (`TBD` exact retention).
- **Headers/CSP:** Next.js security headers, HTTPS everywhere, HSTS, Cloudflare protections; admin behind Cloudflare Access.
- **Dependencies:** lockfiles, Dependabot/audit in CI, least-privilege API keys.

### 9.2 Observability

- **Sentry:** errors + performance for storefront and backend; release tagging; PII scrubbing enabled.
- **Better Stack:** uptime checks on storefront home, Medusa `/health`, admin; alert to owner.
- **Structured logs:** JSON logs with request ID, route, user/role (no PII), latency; AI calls log model, tokens, latency, cost, fallback, error code.
- **Analytics:** GA4 + PostHog events for funnel; server-side `order.placed`; AI consult attribution via `sessionId`; DPDP consent gating.
- **Admin visibility:** AI workspace (sessions, latency, fallback rate, cost), catalog quality, search insights, insights dashboard.

### 9.3 Caching and invalidation

| Data | Where | TTL / invalidation |
|---|---|---|
| Home/PLP/PDP HTML & data | Next.js ISR / fetch cache | Tag-based revalidation on product/collection update |
| Search results (popular queries) | Upstash | Short TTL (e.g., 60–300 s) + index version key |
| Pincode serviceability / COD eligibility | Upstash | Per pincode per day (or shorter for COD rules) |
| Kill-switch / AI config | Upstash + Medusa | Short TTL; invalidated on admin toggle |
| AI rate-limit counters | Upstash | Sliding window / daily reset |
| Product images | Cloudflare CDN + Next Image | Immutable filenames/hashes |
| Session/auth | Medusa | Cookie/session store |

### 9.4 Background jobs and reliability

- Jobs run in Medusa worker: enrichment, embeddings, invoice PDF generation, email dispatch, Shiprocket sync, COD reminders, stale-cart cleanup, backups trigger.
- Retries with exponential backoff and dead-letter visibility in logs/Sentry; idempotent job keys.
- External calls have timeouts; circuit-breaker behavior for LLM (fallback chain) and graceful error states for Shiprocket/Razorpay outages (user-facing message, no silent failure).

### 9.5 Performance

- Storefront targets: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 at p75 mobile (SC-004); hero image `priority`, below-fold lazy, font subsetting/swap, image AVIF/WebP with explicit dimensions.
- AI target: p95 first token < ~6 s (FR-018) via fast primary model, minimal prompt, candidate pre-fetch, streaming.
- Database: pooled connections for app, direct for migrations; indexes on search vectors, foreign keys, order/session lookups; avoid N+1 in storefront data fetching.
- Backend hosted close to Neon and users (Mumbai/Singapore).

### 9.6 SEO

- Server-rendered PDP/PLP with canonical URLs, breadcrumbs, JSON-LD Product/Offer (price, availability, condition, brand, ratings only if real), sitemap, robots, OG images.
- Staging is `noindex` and access-restricted.

### 9.7 Backups and recovery

- Neon point-in-time recovery (per plan limits) + nightly `pg_dump` to R2 with 30-day retention.
- R2 originals retained; invoice PDFs are reproducible from data.
- Restore procedure documented and tested before launch (`TEST_PLAN.md`, `IMPLEMENTATION_PLAN.md`).

## 10. Architecture decisions (summary)

| ID | Decision | Status |
|---|---|---|
| AD-01 | Next.js App Router storefront on Vercel Pro (Mumbai) with Medusa v2 backend | Approved (`TECH_STACK.md`) |
| AD-02 | AI orchestration in Next.js route handlers; Medusa owns candidates, sessions, config | Provisional — validate in Phase 5 |
| AD-03 | Search runs in Medusa/Postgres custom routes; no external search engine at launch | Approved |
| AD-04 | Payment and logistics webhooks terminate at Medusa, not the storefront | Approved |
| AD-05 | Storefront renders AI product cards from DB rows, never from LLM-generated values | Approved (FR-013, BR-007) |
| AD-06 | Tag-based ISR revalidation triggered by Medusa product events | Provisional |
| AD-07 | Monorepo layout (`apps/storefront`, `apps/backend`, `packages/shared`, `evals/`) | Approved — pnpm workspaces (OD-X01 resolved, Phase 1) |
| AD-08 | Resend via Medusa notification module/worker; no email from storefront | Approved |
| AD-09 | GST invoice PDF generated in Medusa worker, stored in R2 | Approved |
| AD-10 | Cloudflare Access + Medusa auth for admin; RBAC middleware server-side | Approved |

## 11. Open architecture decisions

| ID | Decision | What resolves it | Blocks? |
|---|---|---|---|
| OD-X01 | Monorepo vs polyrepo and package manager | **Resolved (Phase 1 scaffold):** pnpm workspaces monorepo — `apps/storefront`, `apps/backend`, `packages/shared`, `evals/` | No |
| OD-X02 | AI orchestration placement (Next route handlers vs Medusa) if streaming/latency issues appear | Phase 5 spike | No |
| OD-X03 | Embeddings provider at launch (self-hosted bge-small vs paid API) | Catalog size/cost check (`TECH_STACK.md` OD-T02) | No |
| OD-X04 | PDF renderer for invoices (React-PDF / pdfkit / headless browser) | Phase 4/6 spike | No |
| OD-X05 | Exact retention periods for AI session logs, search logs, analytics | DPDP/privacy review | No |
| OD-X06 | Background job scheduling mechanism (Medusa scheduled jobs vs platform cron) | Phase 3/4 | No |
| OD-X07 | Backend host (Railway vs Fly.io) and region | Phase 1 trial (`TECH_STACK.md` OD-T06) | No |
| OD-X08 | Search endpoint caching strategy and TTLs | Phase 3 load check | No |

## 12. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Architecture drafted: components, boundaries, data flows, deployment topology, cross-cutting concerns |
| 2026-12-22 | 0.2 | OD-X01 resolved at Phase 1 scaffold: monorepo + pnpm workspaces; §5 status, AD-07, OD table updated |
| 2026-12-29 | 0.3 | Phase 5: orchestration location updated to direct-fetch Groq adapter in storefront AI route handlers; compact ranking candidate payload documented in `AI_SPEC.md` §7.1 |
