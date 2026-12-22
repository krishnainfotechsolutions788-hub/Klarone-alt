# USER FLOWS: Klarone

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22
**Related docs:** `PRD.md` (requirements), `UI_UX_SPEC.md` (screens), `AI_SPEC.md` (agent behaviour), `PAYMENT_SPEC.md` (checkout detail), `AUTHORIZATION_SPEC.md` (permissions)

## 1. Roles and actors

| Actor | Type | Description |
|---|---|---|
| Guest | Human | Unauthenticated visitor; can browse, search, use the AI agent, and check out as guest |
| Customer | Human | Registered buyer (email/password or Google); can view orders, invoices, returns |
| Super Admin | Human (staff) | Owns the store; full access; manages staff and roles |
| Catalog Manager | Human (staff) | Maintains products, refurb fields, CSV imports, tags/specs |
| Order Manager | Human (staff) | Processes orders, COD confirmation, shipping, RTO, refund requests |
| Support Agent | Human (staff) | Read-only orders/customers plus internal notes |
| Finance | Human (staff) | GST invoices, credit notes, refunds, tax settings |
| Developer | Human (staff) | AI/search quality, sessions, evals, kill switch, provider config |
| Analyst | Human (staff) | Aggregate sales/funnel/AI insights |
| Razorpay | System | Online payment processing + webhooks |
| Shiprocket | System | Pincode serviceability, shipping labels, tracking, COD remittance |
| Resend | System | Transactional email delivery |
| Groq / LLM | System | Recommendation ranking and explanations |
| Medusa | System | Commerce engine (catalog, cart, orders, payments) |

## 2. Main journeys

| ID | Journey | Primary actor | PRD requirements |
|---|---|---|---|
| J-01 | Discover and buy by browsing/searching | Guest / Customer | FR-001–FR-005, FR-020–FR-027 |
| J-02 | Get an AI recommendation and buy | Guest / Customer | FR-010–FR-019 |
| J-03 | Pay online via Razorpay | Guest / Customer | FR-023, FR-024, FR-026, FR-027 |
| J-04 | Checkout with Cash on Delivery | Guest / Customer + Order Manager | FR-021, FR-023, FR-025–FR-027 |
| J-05 | Post-purchase: track, invoice, cancel, return | Customer + Order Manager/Finance | FR-031–FR-033, FR-043, FR-044 |
| J-06 | Manage account | Customer | FR-030, FR-031 |
| J-07 | Invite staff and manage roles | Super Admin | FR-047, FR-048 |
| J-08 | Add/import laptops and publish | Catalog Manager | FR-006, FR-041, FR-042, FR-046 |
| J-09 | Fulfil orders, COD remittance, RTO, refunds | Order Manager / Finance | FR-043–FR-045 |
| J-10 | Review AI sessions and improve the agent | Developer | FR-015, FR-016, FR-049 |
| J-11 | Tune search quality | Catalog Manager / Developer | FR-005, FR-046 |
| J-12 | Review business insights | Analyst | FR-050 |

## 3. Step-by-step workflows

### J-01 — Browse and buy (guest)

1. Visitor lands on the home page: hero slider, trust bar, use-case entry points, featured products, AI recommender CTA.
2. Chooses a use-case shortcut (Gaming / Student / Business / Creator), a category, or opens search.
3. On the collection page, applies filters (price, RAM, storage, processor, GPU, screen size, weight, grade, battery health, warranty, availability) and sorts results.
4. Opens a product page: gallery, specs, condition grade, battery health %, warranty, price, pincode delivery check.
5. Optionally adds to compare (up to 3) and compares specs.
6. Adds to cart (quick add from card, or from PDP). Cart drawer opens with item, subtotal, and checkout CTA.
7. Proceeds to checkout (J-03 or J-04).

**Alternate paths:** zero-result search → suggestions; product out of stock → notify-me/related products; price or stock changed → cart revalidates and informs the user.
**Requirements:** FR-001–FR-004, FR-020.

### J-02 — AI recommendation

1. Visitor opens the AI recommender from the hero, nav, search, or a PDP ("Ask Klarone AI").
2. Agent greets with plain-language example chips (e.g., "Laptop for college", "Gaming laptop under ₹50,000", "Lightweight for daily travel", "Laptop for office & Tally", "Not sure — help me choose").
3. Visitor describes the need in their own words (e.g., "I want a laptop under 50k"). The agent does **not** recommend immediately: it first runs a short **discovery step** in plain language — what they will use it for (college/study, office, gaming, editing/design, coding), how often they travel, battery need, brand liking, and comfort with cosmetic marks — asking at most 1–2 short questions (hard cap 3 per session, max 1 per turn) with a "Skip — show best matches" chip. It never asks the user to know RAM/SSD/GPU terms.
4. The agent translates the answers into technical constraints itself (e.g., "gaming" → dedicated GPU; "travels daily" → lightweight; "16 GB" only if the user mentions it) and shows them as human-readable requirement chips ("Student · Under ₹50,000 · Travels daily"). If key info is still missing after the question limit (3 cumulative per session), it states its assumptions and proceeds.
5. System converts requirements into hard constraints (price ≤ X, RAM ≥ Y, GPU present, in stock), runs deterministic SQL filtering/ranking, and builds a candidate pool of ≤20 in-stock SKUs.
6. The LLM ranks the pool and returns the **top 3** with: why it fits, trade-offs, key specs, price, condition grade, battery health, warranty, and a link to each PDP. It may state why other candidates were not chosen.
7. Visitor refines ("cheaper", "lighter", "need 16 GB") and the agent re-runs from step 5 within the same session.
8. Visitor opens a PDP or adds to cart. The session is linked to downstream outcomes (PDP click, add to cart, purchase).

**Alternate / failure paths:**
- No candidate matches → agent explains which constraint failed and suggests relaxations (e.g., raise budget, allow Grade B).
- Primary LLM fails or is rate-limited → fallback chain: secondary LLM → deterministic ranked list with a notice ("AI is busy — here are matches based on your requirements").
- Kill switch on → deterministic list only.
- Visitor asks something out of scope (e.g., non-laptop product) → polite refusal and redirect to laptop help.
- Prompt-injection attempt → ignored; no system-prompt disclosure; session flagged.
- Visitor includes PII (phone/email) in chat → not forwarded to the LLM and redacted in stored session logs.

**Permission:** guest and customer allowed. **Requirements:** FR-010–FR-019.

```mermaid
flowchart TD
    A[Visitor opens AI recommender] --> B[Requirement capture]
    B --> C{Requirements clear?}
    C -- No --> D[Ask 1-2 clarifying questions] --> B
    C -- Yes --> E[Build hard constraints]
    E --> F[SQL filter: in-stock candidates <= 20]
    F --> G{Any candidates?}
    G -- No --> H[Explain failed constraint + suggest relaxation] --> B
    G -- Yes --> I[LLM ranks + explains top 3]
    I --> J{LLM success?}
    J -- No --> K[Fallback: secondary LLM -> deterministic list]
    J -- Yes --> L[Show top 3 with reasons + trade-offs]
    K --> L
    L --> M{Visitor action}
    M -- Refine --> B
    M -- Open PDP / Add to cart --> N[Log outcome + continue shopping]
```

### J-03 — Online payment (Razorpay)

1. From cart, customer opens checkout, enters/selects an Indian shipping address (optional business GSTIN).
2. System validates pincode serviceability (Shiprocket) and shows delivery estimate.
3. Customer chooses "Pay online"; system creates the order and Razorpay payment order server-side.
4. Razorpay checkout opens (UPI / cards / netbanking). Customer completes payment.
5. Razorpay sends a webhook; system verifies the signature, marks the order paid (idempotently), reserves stock, sends confirmation + receipt emails, and generates the GST invoice.
6. Customer lands on the order confirmation page with order ID, invoice link, and tracking placeholder.

**Alternate / failure paths:**
- Payment failed → order remains pending; customer can retry or switch to COD (if eligible).
- Payment pending (e.g., UPI awaiting approval) → pending page with refresh/status; webhook resolves later.
- Webhook arrives twice → ignored after first successful processing (idempotency key).
- Stock/price changed before payment confirmation → order flagged, customer notified, payment refunded or adjusted with consent.
- Browser closed before redirect → order status resolved by webhook; confirmation email still sent.

**Requirements:** FR-023, FR-024, FR-026, FR-027.

### J-04 — Cash on Delivery

1. At checkout, customer selects COD. The option is shown only if the pincode is serviceable and the order value is within the COD cap; COD fee is displayed before order placement.
2. Customer places the order; confirmation email is sent. Order enters `COD pending confirmation`.
3. Order Manager confirms the order (manual call/email for high-value orders as per policy) and creates a Shiprocket shipment (label, pickup).
4. Courier delivers, collects cash + fee, and obtains delivery OTP from the customer.
5. Shiprocket tracking webhook updates the order to delivered; remittance appears in the Shiprocket dashboard.
6. Order Manager reconciles the remittance and marks the COD amount settled.

**Alternate / failure paths:**
- Customer unreachable/refuses delivery → RTO initiated; stock restored on receipt; order closed/refunded per policy.
- Order unconfirmed after SLA → auto-cancel and release stock.
- Pincode not serviceable or over cap → COD hidden with explanation; online payment offered.

**Requirements:** FR-021, FR-023, FR-025–FR-027.

### J-05 — Post-purchase

1. Customer opens **Account → Orders**, selects an order, views status and tracking, and downloads the GST invoice PDF.
2. Before dispatch, the customer may request cancellation; stock is released and refund initiated (Razorpay for prepaid; bank/UPI via RazorpayX or manual for COD).
3. After delivery, the customer may request a return/warranty claim; Order Manager reviews, approves/rejects, and Finance issues a refund + credit note.
4. Customer receives status emails at each transition.

**Edge cases:** partial refunds, damaged-on-arrival, cancellation after dispatch (becomes return), return window `TBD`.

### J-06 — Account management

1. Customer registers with email + password or "Continue with Google".
2. Email verification link → verified account.
3. Customer logs in, manages addresses, views order history.
4. Guest cart merges into the account cart on login.
5. Password reset via email link.

**Edge cases:** email already registered via Google → prompt to use Google; expired verification link → resend.

### J-07 — Staff onboarding and role management

1. Super Admin opens **Staff → Invite user**, enters email and selects role (Catalog Manager, Order Manager, Support Agent, Finance, Developer, Analyst, or Super Admin).
2. Invite email is sent; invitee sets a password and logs in.
3. Admin UI shows only the areas/actions permitted for the role; server-side checks enforce the same rules.
4. Super Admin can change a role or deactivate a user; deactivation revokes sessions immediately.
5. Every privileged action (role change, price change, refund, order status change) is written to the audit log.

**Edge cases:** invite expired → resend; last Super Admin cannot be deactivated/demoted; role change while user is logged in → takes effect on next request.

**Requirements:** FR-047, FR-048; see `AUTHORIZATION_SPEC.md`.

### J-08 — Catalog onboarding

1. Catalog Manager adds a laptop manually or imports a CSV (specs, price, MRP, stock, grade, battery health, warranty, images).
2. System validates the CSV and shows a report (missing fields, invalid values, duplicate SKUs).
3. On save/import, the enrichment pipeline generates: normalized specs, use-case tags, short search summary, search vector, and embedding. Images upload to Cloudflare R2.
4. Catalog Manager reviews tags/specs (quality dashboard flags missing fields) and publishes.
5. Product becomes searchable and visible on the storefront.

**Edge cases:** invalid GPU/RAM value → validation error; image upload failure → product saved as draft; re-import updates existing SKU and re-runs enrichment.

### J-09 — Order operations and fulfilment

1. Order Manager opens the order queue (new / COD to confirm / ready to ship / in transit / delivered / RTO / refund requested).
2. Confirms COD order, creates Shiprocket shipment, prints label, schedules pickup.
3. Tracking webhooks update order status; customer receives shipped/delivered emails.
4. Remittance reconciliation: match Shiprocket remittance to COD orders and mark settled.
5. Refunds/cancellations: process online refund via Razorpay or COD refund via bank/UPI; Finance generates a credit note.
6. Finance ensures GST invoices are generated and numbered sequentially for all orders.

### J-10 — AI quality review loop (Developer)

1. Developer opens **AI Workspace → Sessions**.
2. Filters by outcome (no click, thumbs down, fallback used, purchased), date range, model/prompt version, or search query.
3. Opens a session: sees anonymised requirements, extracted constraints, candidates + scores, redacted prompt/context, response, latency, tokens, cost, fallback flag, and outcome.
4. Clicks **Add to eval dataset** → creates an eval case in `evals/`.
5. Updates prompt/model, runs the eval suite, compares runs side by side.
6. If satisfied, promotes the change (config/prompt version); if something breaks in production, uses the kill switch or provider switch.

**Edge cases:** PII accidentally present → masked before display; eval run failure → previous version stays active.

### J-11 — Search quality tuning

1. Catalog Manager/Developer opens **Catalog quality → Search insights**.
2. Reviews top searches, zero-result searches, and low-click searches.
3. Adds synonyms (e.g., "gaming" → gaming tag + dGPU), corrects use-case tags, or fixes specs.
4. Re-indexes affected products and verifies results.

### J-12 — Business insights

1. Analyst opens **Insights** dashboard.
2. Views sales, conversion funnel, COD vs prepaid split, RTO rate, top searches, and AI consult → purchase attribution.
3. Exports data if needed (CSV).

## 4. Permission-sensitive actions

| Action | Guest | Customer | Super Admin | Catalog Mgr | Order Mgr | Support | Finance | Developer | Analyst |
|---|---|---|---|---|---|---|---|---|---|
| Browse / search / AI consult | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Place order | ✅ | ✅ | — | — | — | — | — | — | — |
| View own orders | — | ✅ | — | — | — | — | — | — | — |
| View all orders | — | — | ✅ | read | ✅ | read | read | read | aggregate |
| Create/edit products | — | — | ✅ | ✅ | — | — | — | — | — |
| Import CSV / edit refurb fields | — | — | ✅ | ✅ | — | — | — | — | — |
| Confirm COD / create shipment | — | — | ✅ | — | ✅ | — | — | — | — |
| Issue refund / credit note | — | request | ✅ | — | request | — | ✅ | — | — |
| Manage staff & roles | — | — | ✅ | — | — | — | — | — | — |
| AI sessions / evals / kill switch | — | — | ✅ | — | — | — | — | ✅ | read |
| Search synonyms / tags | — | — | ✅ | ✅ | — | — | — | ✅ | — |
| View audit log | — | — | ✅ | — | — | — | — | — | — |

*Final enforcement rules live in `AUTHORIZATION_SPEC.md`.*

## 5. Notifications and handoffs

| Event | Channel | Recipient | Trigger |
|---|---|---|---|
| Order placed | Email | Customer | Order created (COD or paid) |
| Payment receipt | Email | Customer | Razorpay webhook success |
| Staff invite | Email | Invitee | Super Admin creates invite |
| Email verification / password reset | Email | Customer | Registration / reset request |
| Order confirmed (COD) | Email | Customer | Order Manager confirms |
| Shipped + tracking link | Email | Customer | Shiprocket shipment created / picked up |
| Delivered | Email | Customer | Tracking webhook delivered |
| Refund / credit note | Email | Customer | Refund processed |
| High-value COD order | Internal alert (admin queue) | Order Manager | COD order above threshold |
| New return request | Internal alert (admin queue) | Order Manager | Customer request |

No SMS at MVP; delivery OTP is handled by the courier.

## 6. Edge cases and failure matrix

| Scenario | Expected behaviour |
|---|---|
| Search returns no results | Show suggestions, popular searches, and nearest matches |
| AI LLM unavailable / 429 | Fallback chain to deterministic results; user informed |
| AI returns invalid/invented product | Rejected by guardrail; retried or fallback; logged as failure |
| Out-of-stock item in cart | Removed/flagged at cart validation; user informed |
| Price changes mid-checkout | Cart revalidates; user confirms new price or removes item |
| Payment failed | Order stays pending; retry / switch method |
| Duplicate webhook | Idempotent handling |
| COD pincode not serviceable | COD hidden; online payment offered |
| COD over value cap | COD hidden; online payment offered |
| RTO | Stock restored; refund/closure per policy |
| Return after window | Rejected with policy explanation |
| Invite expired | Resend invite |
| Last Super Admin deactivation | Blocked |
| Session expired during checkout | Re-login or continue as guest; cart preserved |

## 7. Open decisions

| ID | Decision | Related flow |
|---|---|---|
| OD-F01 | COD value cap, COD fee, manual confirmation threshold | J-04 |
| OD-F02 | Cancellation cutoff (before dispatch only?) | J-05 |
| OD-F03 | Return window and warranty terms | J-05 |
| OD-F04 | Staff invite expiry duration | J-07 |
| OD-F05 | Whether "notify me when in stock" is MVP or post-MVP | J-01 |
| OD-F06 | Whether product CSV import updates existing SKUs or creates new ones | J-08 |
