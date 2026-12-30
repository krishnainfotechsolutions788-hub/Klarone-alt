# TECH STACK: Klarone

**Status:** Approved
**Version:** 0.4
**Last updated:** 2026-12-29

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Technology inventory and decision register: what is selected, why, alternatives, cost, and decision status |
| Source of truth | This document owns technology choices. `TECH_SPEC.md` owns how they fit together |
| Related docs | `TECH_SPEC.md`, `DATABASE_SCHEMA.md`, `API_SPEC.md`, `AI_SPEC.md`, `PAYMENT_SPEC.md`, `SEARCH_SPEC.md`, `AUTHORIZATION_SPEC.md`, `PRD.md` |
| Decision statuses | **Approved** = confirmed by owner; **Provisional** = safe to build on, revisit on trigger; **Open decision** = not chosen |

## 2. Stack summary

**Storefront:** Next.js (App Router, TypeScript) + Tailwind CSS + shadcn/ui.
**Commerce backend + admin:** Medusa v2 (Node.js/TypeScript, self-hosted, MIT).
**Data:** Neon PostgreSQL with `pg_trgm`, `tsvector`, and `pgvector` for hybrid search.
**Auth:** Medusa built-in customer and admin auth (email/password + Google OAuth); email-only, no SMS.
**Payments:** Razorpay (UPI, cards, netbanking) + custom COD workflow; RazorpayX optional for COD payouts.
**AI:** direct-fetch Groq adapter (no Vercel AI SDK dependency; structured JSON calls + streamed validated message); Groq free tier for development and the first production month; paid provider after month 1 (open decision). Deterministic SQL filter/rank engine is the base path.
**Media:** Cloudflare R2 (zero egress) + Next.js Image.
**Cache / rate limiting:** Upstash Redis.
**Email:** Resend (transactional only; no SMS at MVP).
**Logistics:** Shiprocket (pincode serviceability, labels, pickup, tracking, COD remittance).
**Hosting:** Vercel Pro (storefront, Mumbai `bom1`) + Render Free (Medusa API + worker, Singapore; Railway Free fallback) + Cloudflare DNS.
**Analytics / monitoring:** GA4 + PostHog; Sentry + Better Stack; GitHub Actions CI/CD.
**Market:** India (INR, GST, UPI/cards/netbanking, COD).

## 3. Technology inventory

Cost column legend: **Free** = open-source/unlimited, **Free tier** = free with limits (see §6), **Paid** = fixed or usage cost.

| Layer | Technology | Role | Version / constraint | Cost | Free-tier limit / price | Status |
|---|---|---|---|---|---|---|
| Storefront | Next.js (App Router, TypeScript) | Storefront SSR/ISR, route handlers, AI streaming endpoints | Pin at scaffold (current stable) | Free | MIT, unlimited | Approved |
| UI | Tailwind CSS + shadcn/ui + Radix primitives | Styling, accessible components | Current stable | Free | MIT, unlimited | Approved |
| Carousel / motion | Embla Carousel (via shadcn), CSS transitions; motion library TBD | Sliders, micro-interactions | TBD | Free | MIT | Approved (library TBD) |
| Icons / fonts | Lucide; `next/font` (Instrument Serif + Geist direction) | Icons, typography | TBD | Free | Open-source fonts | Approved (exact fonts TBD) |
| Commerce backend + admin | Medusa v2 (self-hosted) | Catalog, variants, inventory, carts, orders, payments, fulfillment, promotions, customers, admin panel, custom modules/routes | Pin at scaffold (v2 line) | Free | MIT; Medusa Cloud optional paid | Approved |
| Runtime | Node.js (LTS supported by Medusa v2) | Medusa server + worker, tooling | Pin at scaffold | Free | Open source | Approved |
| Database | Neon PostgreSQL | Primary relational store | Current managed Postgres | Free tier → Paid | Free: ~0.5 GB storage, ~192 compute-hrs/mo, auto-suspend; Launch ~$19/mo | Approved |
| DB extensions | `pg_trgm`, `tsvector`, `pgvector` | Typo-tolerant keyword search, full-text search, semantic search | Bundled with Neon Postgres | Free | Included | Approved |
| Auth (customers + admin) | Medusa built-in auth | Email/password, Google OAuth, admin sessions | Included with Medusa | Free | Included | Approved |
| Payments (online) | Razorpay | UPI, cards, netbanking; webhooks; refunds | Current API | Paid per txn | No monthly fee; ~2% cards, UPI/netbanking lower (verify current rates); free KYC | Approved |
| Payments (COD) | Custom COD workflow in Medusa | COD eligibility, fee display, confirmation, delivery OTP by courier, reconciliation | Built in-house | Free (software) | — | Approved |
| COD refunds / payouts | RazorpayX (or manual bank/UPI) | COD refund transfers | Optional | Paid per payout | ~₹5/payout (verify) | Open decision |
| AI orchestration | Direct-fetch Groq adapter (`fetch` + SSE) | Structured JSON extraction/ranking + streamed validated reply; zero extra dependencies | Implemented in Phase 5 | Free | — | Approved (OD-AI01 provisional) |
| LLM (dev + month 1 production) | Groq free tier | Ranking + explanation over deterministic candidate pool | Pin model IDs in config | Free | Per-model RPM/TPM/RPD limits; no SLA | Approved |
| LLM (after month 1) | OpenAI / Anthropic / Gemini (paid) | Production ranking + explanation | TBD | Paid | Per-token pricing, model-dependent | **Open decision** |
| Embeddings (dev) | Gemini free embedding tier | Product embeddings for `pgvector` | Current | Free tier | Rate-limited (verify current limits) | Approved |
| Embeddings (launch) | Self-hosted (e.g., bge-small) or paid API | Product embeddings at launch | TBD | TBD | — | **Open decision** |
| Search engine | Postgres hybrid search (no separate engine) | Storefront + admin search | Custom Medusa route | Free | No extra service | Approved |
| Media storage | Cloudflare R2 | Product images, originals + optimized, CDN via `cdn.klarone.in` | S3-compatible API | Free tier → Paid | 10 GB storage, 1M Class A + 10M Class B ops/mo, $0 egress; $0.015/GB-mo after | Approved |
| Image optimization | Next.js Image | Resize, AVIF/WebP, caching | Built into Next.js | Free | — | Approved |
| Cache / rate limit | Upstash Redis | Medusa production event/workflow backend, rate limiting, caching | Serverless Redis | Free tier | ~500k commands/mo | Approved |
| Email (transactional) | Resend | Order confirmation, receipts, shipped/delivered, refunds, staff invites, verification/reset | Current API | Free tier → Paid | 3,000 emails/mo, 100/day; $20/mo for 50k | Approved |
| SMS / OTP | Not used at MVP | — | — | ₹0 | Email only; no DLT registration | Not applicable |
| Logistics | Shiprocket | Pincode serviceability, rates, labels, pickup, tracking webhooks, COD remittance | Current API | Free to start (courier charges per shipment) | Verify current plan | Approved |
| Analytics | GA4 + PostHog | Funnel, attribution, session replay, feature flags | Current | Free tier | GA4 free; PostHog 1M events/mo, 5k recordings | Approved |
| Monitoring | Sentry + Better Stack | Errors, performance, uptime | Current | Free tier | Sentry ~5k errors/mo; Better Stack ~10 monitors (verify) | Approved |
| CI/CD | GitHub Actions | Lint, typecheck, tests, build, migration check, deploy | Current | Free tier | 2,000 min/mo private repos | Approved |
| DNS / CDN / Access | Cloudflare | DNS, CDN, Access protection for admin, Email Routing | Current | Free | Free plan | Approved |
| Storefront hosting | Vercel Pro | Next.js hosting, Mumbai (`bom1`) | Pro plan | Paid | $20/user/mo (Hobby is non-commercial) | Approved |
| Backend hosting | Render Free → Railway Free fallback | Medusa API + worker (long-running Node server) | Singapore (first staging host) | Free (750 instance hours/mo) | $0 until customers; ~$5-10/mo usage-based after upgrade | Approved (first host; final pick at staging test) |
| Domain | Registrar | `klarone.in` (+ `.com` defensively) | TBD | Paid | ~₹800–1,200/yr (.in); ~$10–12/yr (.com) | Approved (name TBD) |
| Mailboxes | Zoho Mail free tier / Cloudflare Email Routing | `support@`, `hello@` etc. | Current | Free tier | Zoho free ~5 users; Email Routing free | Approved |
| AI evals | `evals/` JSONL dataset + script | Launch gate, regression checks | Custom | Free | — | Approved |
| AI coding skills | Project-local agent skills (list in `AI_WORKFLOW.md`) | Assist implementation, UI review, testing | Installed per phase | Free | Never global; project-local only | Planned — not installed |
| Future search engine | Meilisearch / Typesense | Only if catalog > ~10k SKUs or instant-search UX demands | — | Free self-host | — | Deferred |

## 4. Decision details

### D-01 Storefront: Next.js (App Router) — Approved

- **Why:** SEO is the primary acquisition channel for refurbished-laptop searches, so product pages need server rendering, metadata, and JSON-LD. The official Medusa v2 storefront starter is Next.js, and AI streaming works in route handlers without a separate server. Next Image handles responsive AVIF/WebP for image-heavy listings.
- **Alternatives considered:** Vite React SPA (rejected: empty HTML shell hurts indexing, social previews, and needs a separate server for AI streaming; Vite remains in Medusa's admin); React Router v7 SSR (viable fallback if Next.js familiarity is a delivery risk); Astro (good for content, weaker for app-like cart/AI).
- **Trade-offs:** Server Components learning curve; Vercel Pro needed for commercial hosting (or self-host Node).

### D-02 Commerce backend + admin: Medusa v2 (self-hosted) — Approved

- **Why:** MIT-licensed, gives catalog, variants, inventory, carts, orders, payments, fulfillment, promotions, customers, and a full admin dashboard. Custom modules/routes/workflows cover the AI agent, refurb fields, GST invoicing, and COD.
- **Alternatives considered:** Vendure (NestJS-based, smaller ecosystem), Saleor (Python), Shopify headless (fastest but paid and less control), custom NestJS (rejected: duplicates commerce logic).
- **Trade-offs:** v2 concepts (modules/workflows) need learning; ops footprint = Medusa server + worker + Postgres + Redis; Razorpay provider maturity to verify in Phase 4.
- **What we still build:** refurb grading fields, Razorpay provider verification/custom module, COD workflow, GST invoice PDF, pincode/COD rules, AI recommender, search routes, RBAC extensions, AI workspace.

### D-03 Database: Neon PostgreSQL — Approved

- **Why:** Managed Postgres with branching (staging branch, migration branches), no 7-day project pause, `pgvector` support, and no need for Supabase's Auth/Storage (we use Medusa auth + R2).
- **Alternatives considered:** Supabase (extras unused, free project pauses after 7 days), Railway Postgres, self-hosted Postgres.
- **Constraints:** Use pooled connection for the app and direct connection for migrations. Free tier auto-suspends when idle (cold start ~0.5–1 s); move to Launch (~$19/mo) for production when traffic starts. Pick the closest region (Mumbai if offered, else Singapore).

### D-04 Auth: Medusa built-in — Approved (revisit trigger documented)

- **Why:** Avoids a second user database and sync bugs (guest cart merge, COD phone verification, deleted users). Supports email/password and Google OAuth.
- **Alternatives considered:** Clerk (hosted, prebuilt UI, free to ~10k MAU, phone/SMS may cost extra; deferred), Better Auth (self-hosted, free, phone plugin; only if custom backend).
- **Revisit if:** phone-OTP login becomes a launch requirement, or social-login conversion becomes a measured problem.
- **Related:** no SMS at MVP (email only); COD delivery OTP is handled by the courier.

### D-05 Payments: Razorpay + custom COD — Approved

- **Why:** Razorpay covers UPI, cards, netbanking, wallets, EMI, webhooks, and refund-to-source; standard for India. COD is not a Razorpay product, so it is an in-house workflow.
- **COD flow:** eligibility by pincode + value cap, fee shown at checkout, courier collects cash + OTP at delivery, Shiprocket remittance reconciled in admin. COD refunds via RazorpayX or manual bank/UPI transfer.
- **Open:** exact COD cap/fee, RazorpayX vs manual payouts, Razorpay Medusa provider (community plugin vs custom module).

### D-06 AI orchestration + LLM: Direct-fetch Groq adapter + Groq (dev + month 1) — Approved; paid provider after month 1 — Open decision

- **Why direct fetch (Phase 5):** the orchestrator only needs JSON-mode chat completions and one streamed text reply, so a small `fetch` adapter (`apps/storefront/src/lib/ai/groq.ts`) avoids the extra `ai` SDK dependency while keeping provider/model selection in `ai_config`; switching providers remains a config/adapter change (OD-AI01/OD-AI07 provisional).
- **Why Groq free tier:** fast inference and no cost during dev and month 1; good for UI iteration.
- **Mitigations for free-tier risk:** deterministic SQL filter/rank engine is the base path (LLM only ranks/explains top 3 from ≤20 candidates); fallback chain (primary → secondary model → deterministic results); Upstash rate limits + daily token/cost cap; pinned model IDs; kill switch; verify Groq data-retention terms before sending real queries.
- **Exit trigger:** evals below threshold or 429s above ~1–2% of requests → move to paid earlier.
- **Open decision OD-T01:** paid provider after month 1 (OpenAI / Anthropic / Gemini) chosen by eval results: accuracy, cost per consult, latency from India.
- **Embeddings:** Groq has no embeddings; use Gemini free embedding tier in dev; launch choice (self-hosted bge-small vs paid API) is **Open decision OD-T02**.

### D-07 Search: Postgres hybrid (tsvector + pg_trgm + pgvector) — Approved

- **Why:** At hundreds–low thousands of SKUs, Postgres handles keyword, typo tolerance, structured filters (JSONB + GIN), and semantic similarity with zero extra services/cost, next to product data. Hybrid ranking via Reciprocal Rank Fusion keeps exact model queries strong.
- **Enrichment pipeline:** on product create/update, generate normalized specs, use-case tags, search summary, `tsvector`, and embedding; admin can edit and re-index.
- **Future trigger:** Meilisearch/Typesense only above ~10k SKUs or if instant-search UX requires it.
- **Detail:** `SEARCH_SPEC.md`.

### D-08 Media: Cloudflare R2 — Approved

- **Why:** Laptop listings are read- and bandwidth-heavy; R2 has zero egress fees, 10 GB free, S3-compatible API (works with Medusa's S3 file provider and presigned uploads), and Cloudflare's CDN edge in India. Next Image handles resizing/format conversion.
- **Alternatives considered:** Cloudinary (best transformations/background removal, but credits deplete under bandwidth and paid tiers jump steeply), Supabase Storage (not using Supabase), self-hosted.
- **Revisit if:** automated background removal/smart cropping/video becomes a requirement — can add Cloudinary for that pipeline only while keeping originals in R2.
- **Setup (2026-12-22):** R2 activation requires a card/payment method even on the free tier. **Owner added the card and confirmed R2 (2026-12-22).** Setup complete for local/staging: bucket `klarone-medusa` (APAC), Medusa `@medusajs/medusa/file-s3` wired conditionally (`region=auto`, `prefix=products/`, `acl: false`) and verified end-to-end — upload via the Medusa file module → `https://pub-98dc5c447b17459c9b269fd2dd08048e.r2.dev/products/<key>` → public GET 200 → delete → 404 (`pnpm --filter @klarone/backend check:storage`); storefront `images.remotePatterns` allows that host for `/products/**`. **Before production:** switch `S3_PUBLIC_URL` and `remotePatterns` to the `cdn.klarone.in` custom domain (with `DEPLOY-06`); `r2.dev` is rate-limited and dev/staging only. See `docs/STATE.md` SVC-01.

### D-09 Email: Resend — Approved

- **Why:** ~3,000 emails/month free (100/day), clean API, React Email templates, webhooks, strong deliverability (Amazon SES underneath). Email-only at MVP; no SMS.
- **Setup:** sending subdomain `send.klarone.in`, From `orders@klarone.in`; SPF/DKIM/DMARC in Cloudflare DNS.
- **Alternatives:** Brevo, ZeptoMail, AWS SES (cheaper at high volume, more setup).
- **Trigger:** >3k/month → Resend paid or AWS SES.

### D-10 Cache/rate limit: Upstash Redis — Approved

- **Why:** Serverless Redis, free ~500k commands/month, needed for Medusa production event bus/workflow engine and for AI/search rate limits and caching.
- **Watch:** command volume may exceed the free tier once Medusa workflows run in production; monitor and upgrade (pay-as-you-go) rather than throttle.

### D-11 Logistics: Shiprocket — Approved

- **Why:** Aggregator with pincode serviceability API, rate comparison, labels, pickup, tracking webhooks, COD remittance, and RTO handling; free to start.
- **Alternatives:** Delhivery direct (fewer couriers, direct contract).

### D-12 Hosting, DNS, mailboxes — Approved

- **Storefront:** Vercel Pro, Mumbai (`bom1`). Hobby is non-commercial.
- **Backend:** Render Free (Singapore) first staging host for the Medusa API + worker (long-running Node; not serverless; `MEDUSA_WORKER_MODE=shared`); fall back to Railway Free if 0.1 CPU is too slow. Final staging verification deferred until deploy setup.
- **DNS/CDN/Access:** Cloudflare (DNS, CDN, Access protection on `admin.klarone.in`).
- **Mailboxes:** Zoho Mail free tier or Cloudflare Email Routing at start; Google Workspace later.

### D-13 Observability, analytics, CI/CD — Approved

- **Sentry** (errors + performance) + **Better Stack** (uptime).
- **GA4 + PostHog** (funnels, session replay, feature flags); server-side `order.placed` events from Medusa.
- **GitHub Actions** for lint, typecheck, tests, build, migration check; auto-deploy staging, manual promote production.
- **Backups:** Neon PITR + nightly `pg_dump` to R2 (30-day retention).

## 5. Compatibility and version policy

- **Node.js:** use the LTS version supported by Medusa v2 at scaffold time; record exact version in `README.md` and `.nvmrc`. `TBD` until scaffold.
- **PostgreSQL:** Neon managed Postgres with `pg_trgm`, `pgvector`, and built-in full-text search. Record exact version at scaffold.
- **Browsers:** last 2 stable versions of Chrome, Safari, Firefox, Edge; iOS Safari and Chrome Android for mobile.
- **Version pinning:** commit lockfiles; pin Medusa/Next.js/React versions at scaffold; pin LLM model IDs in config (`LLM_MODEL`, fallback model IDs); upgrade deliberately with evals re-run for model changes.
- **Migrations:** direct (non-pooled) connection for Medusa migrations; run on staging Neon branch first, then production.
- **Environment config:** `.env.example` in repo; real secrets only in Vercel/Render (or Railway fallback)/Cloudflare env settings.

## 6. Free-tier limits and cost summary

### 6.1 Monthly cost at launch

| Item | Month 1 | Steady state (after month 1) |
|---|---|---|
| Vercel Pro | $20 | $20 |
| Backend (Render Free first; Railway Free fallback until customers) | $0 | $0–10 (upgrade before real orders) |
| Neon Postgres | $0 (free tier) | $0–19 (Launch when needed) |
| Upstash Redis | $0 | $0 (upgrade if >500k commands) |
| Cloudflare R2 | $0 | ~$0–2 |
| Resend | $0 | $0 (until >3k emails/mo) |
| Sentry + Better Stack + PostHog + GA4 | $0 | $0 |
| GitHub Actions / Cloudflare / Zoho | $0 | $0 |
| Domain (amortized) | ~$1 | ~$1 |
| LLM | $0 (Groq free) | Paid provider (usage-based) |
| **Approx. total** | **≈ $26–31/mo** | **≈ $45–55/mo + LLM usage** |

Plus: Razorpay transaction fees (~2% cards, UPI/netbanking lower — verify), optional RazorpayX payout fees, courier charges, and any SMS later (not used at MVP).

### 6.2 Free-tier watch list

| Service | Limit | Risk / action |
|---|---|---|
| Neon | ~0.5 GB storage, ~192 compute-hrs/mo, auto-suspend | Cold starts; move to Launch for production |
| Groq | Per-model RPM/TPM/RPD, no SLA | Most likely production bottleneck; fallback + rate limits + paid backup key tested before launch |
| Resend | 3,000/mo, 100/day | Fine early; upgrade at volume |
| Upstash | ~500k commands/mo | Monitor Medusa workflow usage; upgrade before throttling |
| R2 | 10 GB storage, 1M Class A, 10M Class B ops/mo | Upgrade at scale; egress always free |
| Sentry | ~5k errors/mo | Noisy bugs can exhaust it; add filters |
| PostHog | 1M events/mo, 5k recordings | Fine early |
| GitHub Actions | 2,000 min/mo private | Keep CI lean |
| Vercel Hobby | Non-commercial only | Not usable for Klarone; Pro required |
| Cloudflare | Free plan | Fine; Access for admin is free |

## 7. Alternatives considered and rejected (summary)

| Area | Rejected option | Reason |
|---|---|---|
| Storefront | Vite React SPA | Poor SEO, no server runtime for AI streaming, not Medusa's official starter |
| Backend | Separate NestJS service | Duplicates Medusa; slower to ship for solo dev |
| Database | MongoDB | Wrong for relational orders/inventory; Medusa requires Postgres |
| Database | Supabase (for now) | Auth/Storage unused; free project pauses after 7 days |
| Auth | Clerk / Better Auth (for now) | Second user store + sync complexity; revisit for phone OTP |
| Media | Cloudinary | Bandwidth/credits and steep paid tiers for image-heavy catalog |
| SMS | MSG91/Twilio | Not needed at MVP; email-only; avoids DLT registration |
| Search engine | Meilisearch/Typesense | Unnecessary at launch catalog size; Postgres is sufficient |
| Payments | Stripe | Razorpay is the practical India choice (UPI/netbanking/INR) |
| Hosting | Vercel Hobby | Non-commercial only |
| LLM | Paid provider from day 1 | Cost saving during dev + month 1; Groq free tier approved |

## 8. Open technology decisions

| ID | Decision | What resolves it | Blocks? |
|---|---|---|---|
| OD-T01 | Paid LLM provider after month 1 (OpenAI / Anthropic / Gemini) | Eval results: accuracy, cost per consult, latency from India | No — month 1 uses Groq |
| OD-T02 | Embeddings provider at launch (self-hosted bge-small vs paid API) | Cost/quality check on catalog; switching requires re-embedding | No — dev uses Gemini free tier |
| OD-T03 | Exact Node.js / Medusa v2 / Next.js versions | Pin at project scaffold | No |
| OD-T04 | Razorpay provider on Medusa v2: community plugin vs custom payment provider module | Verify plugin v2 compatibility in Phase 4; budget 1–2 days for custom module | Yes — Phase 4 checkout |
| OD-T05 | COD refunds: RazorpayX vs manual bank/UPI | Cost/volume decision | No — Phase 7 |
| OD-T06 | Backend host: Render Free first, Railway Free fallback | Test deploy at staging (region, price, DX) | No |
| OD-T07 | Domain name (`.in` / `.com`) and legal brand | Availability check and purchase | Yes — before launch |
| OD-T08 | Exact brand fonts/logo tokens | Brand decision (`UI_UX_SPEC.md` OD-U01) | No |

## 9. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Skeleton created |
| 2026-12-22 | 0.2 | Final decisions recorded with cost status, free-tier limits, rationale, alternatives, open decisions |
| 2026-12-22 | 0.3 | Added project-local AI skills row (policy and list in `AI_WORKFLOW.md`) |
| 2026-12-29 | 0.4 | Phase 5: D-06 AI orchestration recorded as direct-fetch Groq adapter (structured JSON calls + streamed validated message, no Vercel AI SDK dependency); OD-AI01 provisional |
