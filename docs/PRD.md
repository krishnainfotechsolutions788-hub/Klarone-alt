# PRD: Klarone — Refurbished Laptop Ecommerce

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22

## 1. Document status and version

| Field | Value |
|---|---|
| Status | Draft — awaiting review |
| Version | 0.1 |
| Source of truth | This document owns product scope, requirements, and business rules |
| Related docs | `USER_FLOWS.md`, `UI_UX_SPEC.md`, `AI_SPEC.md`, `SEARCH_SPEC.md`, `PAYMENT_SPEC.md`, `AUTHORIZATION_SPEC.md` |

## 2. Product overview

Klarone is a web ecommerce store selling **refurbished laptops in India**. The storefront lets customers browse and filter a spec-rich catalog, get a personalised laptop recommendation from an **AI agent**, and buy with online payment (Razorpay) or cash on delivery (COD). A role-based admin panel lets staff manage the catalog, orders, payments, shipping, users, and — for the developer role — inspect and improve the recommendation agent.

The AI recommender is the core differentiator and is **launch-blocking**: the storefront does not take public traffic until the agent passes its evaluation gate.

## 3. Problem statement

Buying a refurbished laptop in India is confusing: buyers must compare specs (CPU, RAM, GPU, storage, screen, battery health, warranty) against a budget and an intended use, while judging whether a refurbished unit is trustworthy. Existing listings are spec-heavy and hard to navigate, and generic search fails on intent queries like "gaming laptop under ₹50k" or "light laptop for CA articleship". Sellers also lack a reliable way to structure refurbished inventory data and verify that their recommendations are actually good.

## 4. Product vision and desired outcomes

- **For buyers:** "Tell us what you need, get the right refurbished laptop at the right price, with confidence in its condition and warranty."
- **For Klarone:** a trustworthy, search-optimised store with a measurable, continuously improving recommendation engine.
- **Outcomes:** a customer can go from an intent query to a recommended, in-stock laptop and complete checkout end-to-end; staff can run the store without engineering help; the developer can review real recommendation sessions and improve the agent weekly.

## 5. Target users and personas

| Persona | Description | Primary needs |
|---|---|---|
| **Buyer — student / budget** | College student or first-time buyer, budget-conscious, often mobile | Affordable, reliable laptop; clear condition/warranty; COD |
| **Buyer — gamer** | Wants dedicated GPU, high refresh, 16 GB+ RAM | Correct spec filtering; trustworthy GPU details |
| **Buyer — professional / creator** | Developer, designer, video editor, CA/office worker | RAM/CPU/GPU fit for software; portability and battery |
| **Buyer — business** | Small business buying multiple units, may need GST invoice | GST invoice, bulk availability, warranty |
| **Super Admin** | Owner of Klarone | Full control, staff management, oversight |
| **Catalog Manager** | Adds and maintains laptop listings | Fast bulk import, refurb fields, tag/spec quality |
| **Order Manager** | Processes orders, COD, shipping | Order status, COD remittance, RTO, refunds |
| **Support Agent** | Handles customer queries | Read access to orders/customers, notes |
| **Finance** | Handles invoices, refunds, tax | GST invoices, credit notes, refunds |
| **Developer** | Owns AI/search quality | Session explorer, evals, model/prompt comparison, kill switch |
| **Analyst** | Reviews sales and funnel performance | Aggregate reports, AI/search metrics |

## 6. Goals and measurable success criteria

| ID | Goal | Success criterion |
|---|---|---|
| SC-001 | Recommendation quality | AI launch gate passed before public launch (see FR-018 / `AI_SPEC.md`) |
| SC-002 | End-to-end purchase | A test customer completes both a Razorpay and a COD order on staging with confirmation email and GST invoice |
| SC-003 | Search works for intent queries | 20-query search eval passes: "gaming laptop", "student laptop under 30k", exact model "Latitude 5420" all return correct results |
| SC-004 | Storefront speed | Core Web Vitals "Good" at p75 on mobile for PLP and PDP (LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1) |
| SC-005 | Trustworthy billing | 100% of placed orders generate a GST-compliant invoice PDF with sequential numbering |
| SC-006 | Operable by staff | Super Admin can create a staff user with a role, and that user sees and can act on only permitted areas |
| SC-007 | Improvement loop | Developer can find a bad session, inspect it, and add it to the eval dataset in under 2 minutes |
| SC-008 | Security | Zero open P0/P1 security findings at launch review |

*Business targets (conversion rate, revenue, AOV, return rate) are `TBD` — not invented in this document.*

## 7. Non-goals and out-of-scope (MVP)

- Marketplace with third-party sellers.
- Subscriptions, laptop rentals, trade-in / buyback.
- Mobile app (web is mobile-first responsive only).
- Human live chat / customer support chat.
- Loyalty/referral programs.
- Multi-currency, multi-language.
- Custom CMS / blog engine.
- ML-based ranking or price prediction.
- Phone-OTP login and SMS notifications (email only at MVP).
- Real-time features (live stock push, live chat).

## 8. MVP scope

### 8.1 Storefront (customer)

- Home with use-case entry points (Gaming, Student, Business, Creator), featured products, trust signals, AI recommender CTA.
- Catalog with full spec filters, sorting, pagination, SEO URLs.
- Product detail page with gallery, specs, refurb condition (cosmetic grade, battery health %, warranty), delivery pincode check.
- Compare up to 3 laptops.
- Hybrid search: keyword, typo tolerance, synonyms, natural-language intent, facets, zero-result handling.
- AI recommender: conversational requirement capture, ranked top 3 with reasons and trade-offs, refine, deterministic fallback.
- Guest cart; coupons; pincode serviceability; COD and Razorpay checkout.
- Customer account: email/password + Google login, addresses, order history, tracking, GST invoice download, cancel/return request.
- Email notifications: order confirmation, payment receipt, shipped, delivered, refund/credit note.
- Trust and policy pages: refurb process, grading guide, warranty, returns, shipping, FAQs, contact, privacy, T&C.
- SEO: server-rendered product pages, JSON-LD Product/Offer, breadcrumbs, canonical, sitemap, OG images.
- Analytics funnel and DPDP consent notice.

### 8.2 Admin panel

- All standard Medusa admin capabilities (products, variants, inventory, orders, customers, discounts, fulfillment, settings).
- Refurb attributes: condition grade, battery health %, cosmetic notes, warranty months, testing checklist, accessories included, original MRP vs selling price.
- Bulk CSV import/export of laptops with validation and enrichment trigger.
- Order operations: COD confirmation status, remittance reconciliation, RTO handling, cancellations, refunds (online + COD via RazorpayX).
- GST invoicing: sequential numbering, HSN 8471, CGST/SGST/IGST split, credit notes.
- Shiprocket integration: rates, labels, pickup, tracking sync, pincode + COD rules.
- Catalog quality dashboard: missing specs/images, untagged products, top and zero-result searches, synonym management.
- Staff and access management: super admin creates users, assigns roles, email invite, deactivate, audit log.
- AI monitoring (Developer role): session explorer, outcome filters, redacted prompt inspection, eval dataset export, model/prompt comparison, kill switch.
- Insights: sales, conversion, COD vs prepaid, RTO rate, AI consult → purchase attribution.

### 8.3 Deferred (post-MVP candidates)

Saved recommendations, PDP-embedded recommendations, reviews, wishlist, warranty self-service, trade-in, EMI display, prepaid discounts, WhatsApp notifications, phone-OTP login, A/B testing, review requests, blog/guides, Meilisearch.

## 9. Functional requirements

Requirement strength: `MUST` = required for MVP launch; `SHOULD` = expected unless blocked; `MAY` = optional.

### Discovery and catalog

| ID | Requirement |
|---|---|
| FR-001 | The storefront MUST provide a home page with use-case entry points (Gaming, Student, Business, Creator), featured products, trust signals, and a prominent AI recommender entry. |
| FR-002 | The catalog page MUST support filtering by brand, price range, RAM, storage, processor, GPU, screen size, weight, condition grade, battery health, warranty, and availability, with sorting and pagination. |
| FR-003 | The product detail page MUST show gallery images, structured specs, condition grade explanation, battery health %, warranty months, price, stock status, and a pincode delivery estimate check. |
| FR-004 | The storefront SHOULD allow comparing up to 3 laptops side by side with differing specs highlighted. |
| FR-005 | Search MUST be hybrid (keyword + typo tolerance + semantic), support natural-language intent queries, expose facets, and handle zero-result queries with suggestions. |
| FR-006 | Every product MUST have structured specs, use-case tags, a short search summary, and an embedding; these MUST be generated/refreshed when the product is created or updated and MUST be editable/reviewable by the Catalog Manager. |
| FR-007 | Storefront navigation, collections, filters, product cards, and AI prompts MUST lead with plain-language use cases and needs (e.g., Gaming, Student/College, Business/Office, Creator, Lightweight, budget ranges) rather than hardware jargon. Technical specs MUST remain available for informed buyers with plain-language "what this means for you" explanations. |

### AI recommender

| ID | Requirement |
|---|---|
| FR-008 | The agent MUST run a discovery step before recommending: a stated budget alone is insufficient. When the primary use case (or other key intent such as portability/battery need) is unknown, it MUST ask 1–2 plain-language questions (hard cap 3 per session, max 1 per turn) with a "Skip — show best matches" option, translate the answers into technical constraints itself, and MUST NOT ask the user for RAM/SSD/GPU jargon unless the user raises it. |
| FR-010 | The AI agent MUST capture requirements conversationally (budget, primary use case, software/apps, portability, battery, brand preference) and ask clarifying questions when requirements are ambiguous. |
| FR-011 | The recommender MUST derive hard constraints, retrieve a candidate pool of at most 20 in-stock products via deterministic SQL filtering/ranking, and have the LLM rank and explain the top 3 with reasons and trade-offs, linking to each PDP. |
| FR-012 | The user MUST be able to refine requirements within the same session and receive updated recommendations. |
| FR-013 | The agent MUST only recommend real, in-stock SKUs with real prices and specs. It MUST NOT invent products, prices, specs, or availability. |
| FR-014 | The recommender MUST have a fallback chain: primary LLM → secondary LLM → deterministic results with a clear "AI is busy" message. A kill switch MUST allow disabling the LLM without a deploy. |
| FR-015 | Every consultation MUST be logged for the Developer role: anonymised user ID, entry point, messages, extracted requirements, filters used, candidates and scores, model + prompt version, latency, tokens, cost estimate, fallback used, errors, final top 3, and outcomes (impressions, PDP clicks, add to cart, purchase, order attribution). |
| FR-016 | Users SHOULD be able to give explicit feedback (thumbs up/down plus reason chips), and implicit signals (click, add to cart, purchase) MUST be recorded. |
| FR-017 | The agent MUST be rate-limited per IP and capped by a global daily token/cost limit. |
| FR-018 | AI MUST be launch-blocking: the eval gate (see `AI_SPEC.md`) must pass before public launch. Thresholds: ≥90% hard-constraint satisfaction, 0 hallucinations, ≥80% human usefulness rating, fallback verified with the LLM disabled, p95 first token < ~6 s. |
| FR-019 | Prompts and LLM inputs MUST NOT contain customer PII; only anonymised requirements and public catalog data. |

### Cart and checkout

| ID | Requirement |
|---|---|
| FR-020 | The storefront MUST provide a guest cart (add, update quantity, remove) that persists across sessions and merges into the customer account on login. |
| FR-021 | Checkout MUST validate pincode serviceability and show delivery estimate and COD eligibility for that pincode. |
| FR-022 | The storefront SHOULD support coupon/promotion codes. |
| FR-023 | Checkout MUST collect an Indian shipping address (with optional business GSTIN) and offer payment by Razorpay (UPI, cards, netbanking) or COD where eligible. |
| FR-024 | Razorpay payments MUST be created server-side, confirmed via verified webhooks, and handle success, failure, pending, and retry states. |
| FR-025 | COD orders MUST be recorded with COD status and reconciled against courier remittance; delivery OTP is handled by the courier. |
| FR-026 | Order creation and webhook processing MUST be idempotent. |
| FR-027 | A confirmation email MUST be sent for every placed order; a payment receipt email MUST be sent for online payments. |

### Accounts and post-purchase

| ID | Requirement |
|---|---|
| FR-030 | Customers MUST be able to register/login with email + password or Google via Medusa auth, with email verification and password reset. |
| FR-031 | Customers MUST be able to view and edit profile/addresses, view order history and details, track shipments, and download the GST invoice. |
| FR-032 | Customers MUST be able to request cancellation or return/refund and see request status. |
| FR-033 | Transactional emails MUST be sent for order confirmation, shipped, delivered, and refund/credit note. |

### Admin

| ID | Requirement |
|---|---|
| FR-040 | The admin panel MUST provide all standard Medusa admin capabilities. |
| FR-041 | Product editing MUST include refurb fields: condition grade, battery health %, cosmetic notes, warranty months, testing checklist, accessories included, original MRP, selling price. |
| FR-042 | The admin MUST support bulk CSV import/export of laptops with a validation report and automatic enrichment trigger. |
| FR-043 | The admin MUST support COD confirmation status, remittance reconciliation, RTO handling, cancellations, and refunds (online and COD). |
| FR-044 | The system MUST generate GST-compliant invoice PDFs with sequential numbering and credit notes for refunds. |
| FR-045 | The admin MUST integrate Shiprocket for rates, labels, pickup, tracking sync, and pincode/COD rules. |
| FR-046 | The admin MUST provide a catalog quality dashboard: missing specs/images, untagged products, top searches, zero-result searches, and synonym management. |
| FR-047 | Super Admin MUST be able to invite staff by email, assign roles, deactivate users, and view an audit log. |
| FR-048 | Role permissions MUST be enforced server-side on every admin route, not only hidden in the UI (see `AUTHORIZATION_SPEC.md`). |
| FR-049 | Developer role MUST have an AI observability workspace: session explorer, outcome/date/model filters, redacted prompt inspection, one-click add to eval dataset, eval run comparison, kill switch, provider switch. |
| FR-050 | Admin SHOULD show insights: sales, conversion, COD vs prepaid split, RTO rate, and AI consult → purchase attribution. |

### Platform

| ID | Requirement |
|---|---|
| FR-060 | Analytics MUST track the funnel (view → search/AI consult → PDP → add to cart → checkout → purchase) and attribute orders to AI consultations; order events MUST be sent server-side. |
| FR-061 | The storefront MUST include legal and trust pages: privacy policy, T&C, returns/warranty/shipping policies, FAQs, contact, grievance contact. |
| FR-062 | Product and category pages MUST be server-rendered with SEO metadata, JSON-LD Product/Offer, breadcrumbs, canonical URLs, sitemap, robots, and OG images. |
| FR-063 | The storefront MUST show a DPDP-compliant consent notice before non-essential analytics cookies. |
| FR-064 | Storefront interaction and motion MUST follow `UI_UX_SPEC.md` (hover/active feedback, drawers, streaming AI states, scroll reveals) and MUST honour `prefers-reduced-motion`. |

## 10. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-001 | Performance: Core Web Vitals "Good" at p75 on mobile for PLP/PDP; AI p95 first token < ~6 s. |
| NFR-002 | Mobile-first responsive design across phone, tablet, desktop. |
| NFR-003 | SEO: product and category pages must be server-rendered and indexable. |
| NFR-004 | Security: server-side authorization, secret management, rate limiting, input validation, prompt-injection defenses. |
| NFR-005 | Privacy: DPDP Act compliance, consent, data minimisation, retention limits; no PII in prompts or docs. |
| NFR-006 | Resilience: LLM failure/rate-limit must degrade gracefully to deterministic recommendations; payment webhooks must be retry-safe. |
| NFR-007 | Observability: error tracking (Sentry), uptime monitoring (Better Stack), structured logs, LLM call logs with latency/tokens/cost. |
| NFR-008 | Accessibility: WCAG 2.1 AA target for storefront key flows. |
| NFR-009 | Maintainability: docs are the source of truth and are updated with every behaviour change; tests cover core flows. |
| NFR-010 | Data: PostgreSQL in the closest region (Mumbai/Singapore), nightly logical backups to R2. |

## 11. Business rules and constraints

| ID | Rule |
|---|---|
| BR-001 | Refurb condition = cosmetic grade + battery health % + warranty months; grade definitions are managed in the admin and shown on the PDP (exact grade thresholds `TBD`). |
| BR-002 | Displayed prices are in INR and GST-inclusive; original MRP and selling price are shown separately. |
| BR-003 | COD is available only for serviceable pincodes and orders within the COD value cap (cap and fee `TBD`); COD fee is shown at checkout before order placement. |
| BR-004 | Prepaid refunds go back to the original payment method via Razorpay; COD refunds are paid via bank/UPI transfer (RazorpayX or manual). |
| BR-005 | Every order gets a GST invoice (HSN 8471, CGST/SGST/IGST as applicable, sequential numbering); refunds get credit notes. Tax rate and margin-scheme applicability are `TBD — confirm with CA`. |
| BR-006 | Only in-stock products are purchasable; stock is reserved at order placement and released on cancellation/expiry. |
| BR-007 | The AI agent may only present products from the deterministic candidate pool, with prices and specs exactly as stored in the catalog. |
| BR-008 | Returns window, warranty terms, and RTO handling rules are `TBD`. |
| BR-009 | Staff accounts are created only by Super Admin; access is role-based (see `AUTHORIZATION_SPEC.md`). |

## 12. Dependencies and assumptions

**Dependencies:** Medusa v2, Neon Postgres (`pg_trgm`, `tsvector`, `pgvector`), Cloudflare R2, Upstash Redis, Resend, Razorpay (account + KYC), Shiprocket, Groq (dev + month 1), Gemini embeddings (dev), Vercel Pro, Railway/Fly, Cloudflare DNS, domain registrar, CA for GST.

**Assumptions (to confirm):**
- A1: Klarone is a single seller (own or dropship inventory), not a marketplace.
- A2: India-first launch: INR, GST, UPI/cards/netbanking, COD.
- A3: Product catalog size at launch is hundreds of SKUs, not tens of thousands (Postgres search is sufficient).
- A4: Email-only communication is acceptable at MVP (no SMS/phone OTP).
- A5: Groq free tier is sufficient for dev and month 1 production; paid provider after month 1 is an open decision.
- A6: Images are supplied by the catalog team; no automated image sourcing.

## 13. Risks

| ID | Risk | Impact | Mitigation |
|---|---|---|---|
| R-001 | Catalog data quality (specs, GPU, use-case tags) is poor or incomplete | AI and search recommendations fail; launch gate not met | Enrichment pipeline, CSV validation, admin quality dashboard, tag review, start data work in Phase 2 |
| R-002 | Groq free-tier rate limits / no SLA | Recommendations unavailable or slow under load | Deterministic fallback, secondary model, paid backup key tested before launch, rate limits and caching |
| R-003 | Razorpay + Medusa v2 provider maturity | Checkout delay | Verify early in Phase 4; budget 1–2 days for a custom payment provider module |
| R-004 | GST rate / margin scheme ambiguity for used goods | Wrong invoices, compliance risk | Confirm with CA before Phase 6 invoice work (start in Phase 0/1) |
| R-005 | COD RTO and fraud | Revenue loss | COD cap, pincode risk rules, manual confirmation for high-value orders, prepaid incentive |
| R-006 | Solo-developer bandwidth / scope creep | Launch slip | Phase gates, explicit non-goals, ruthless scope cuts |
| R-007 | Free-tier limits (Upstash 500k commands, Resend 100/day, Neon suspend, Sentry errors) | Feature degradation | Monitor usage from day one, upgrade plan before limits hit |
| R-008 | Groq model rotation/deprecation | Agent breakage | Pin model IDs in config, re-run evals before switching, kill switch |
| R-009 | Weak product photography | Low conversion | Image guidelines and validation in admin |

## 14. Open decisions

| ID | Decision | What resolves it |
|---|---|---|
| OD-001 | Production LLM provider after month 1 (OpenAI / Anthropic / Gemini paid) — ties `TECH_STACK.md` OD-T01 | Eval results: accuracy, cost per consult, latency from India |
| OD-002 | GST rate and whether the margin scheme applies to refurbished laptops | CA confirmation |
| OD-003 | Stock source: own inventory vs dropship | Business decision |
| OD-004 | Legal entity name, GSTIN, registered address | Business/legal setup |
| OD-005 | COD value cap, COD fee, return window, warranty terms | Business policy |
| OD-006 | Domain and legal brand name — ties `TECH_STACK.md` OD-T07 | Availability check and purchase |
| OD-007 | Visual brand identity / final assets | Direction chosen: Pebble "Wellina" preset inspiration (trust-first editorial; forest green, sage, lime accent, serif-italic display headlines). Draft tokens verified from live demo (`UI_UX_SPEC.md` §1.4); final logo, font licensing, and any token adjustments `TBD` (ties `TECH_STACK.md` OD-T08 / `UI_UX_SPEC.md` OD-U01) |
| OD-008 | Exact production launch date | Derived from phase progress |

## 15. Acceptance criteria

The MVP is acceptable for launch when:

1. A new visitor can search or ask the AI agent, receive a valid recommendation (or correct search results), open a PDP, add to cart, and complete both a Razorpay (test-mode before go-live) and a COD order on staging.
2. The AI launch gate (FR-018) passes on the final eval set, and the fallback works with the LLM disabled.
3. Every placed order produces a GST invoice PDF and sends the correct emails.
4. Each of the 7 roles can log in and sees only permitted actions; permission tests pass.
5. The Developer can review a real session, inspect the redacted prompt, and export it to the eval dataset.
6. Core Web Vitals pass on mobile PLP/PDP, and product pages have valid JSON-LD and are indexable.
7. Legal pages, consent notice, monitoring, alerts, backups, and the go-live checklist are complete.
8. No open P0/P1 security findings.
