# API SPEC: Klarone

**Status:** Approved
**Version:** 0.2
**Last updated:** 2026-12-30

## 1. Document status

| Field | Value |
|---|---|
| Purpose | API surface and contracts: routes, auth, validation, errors, pagination, rate limits, webhooks |
| Source of truth | This document owns endpoint contracts. `DATABASE_SCHEMA.md` owns data; `TECH_SPEC.md` owns architecture; `AUTHORIZATION_SPEC.md` owns permissions |
| Related docs | `TECH_SPEC.md`, `DATABASE_SCHEMA.md`, `AI_SPEC.md`, `PAYMENT_SPEC.md`, `SEARCH_SPEC.md`, `AUTHORIZATION_SPEC.md` |

## 2. Conventions

- **Hosts:** `https://api.klarone.in` (prod), `https://api.staging.klarone.in` (staging), `https://klarone.in` (storefront), `https://admin.klarone.in` (Medusa admin).
- **Route namespaces (Medusa v2 conventions):** `/store/*` (storefront-facing Medusa routes), `/admin/*` (admin routes), `/auth/*` (Medusa auth), `/hooks/*` (inbound webhooks), `/health` (liveness/readiness). Storefront-owned routes live under `/api/*` on the storefront host.
- **Versioning:** no URL version segment at MVP. Changes are additive; breaking changes use a new route path. Exact Medusa core paths are verified against the installed Medusa v2 version at scaffold.
- **Format:** JSON (`application/json`), UTF-8. Timestamps are ISO-8601 UTC. IDs are opaque strings.
- **Money:** custom endpoints use **integer paise** with `_paise` suffix (e.g. `price_paise: 3499900` = ₹34,999). Medusa core endpoints keep Medusa's native money format. Display currency is INR.
- **Validation:** Zod schemas in `packages/shared`; malformed body → `400 VALIDATION_ERROR`; semantically invalid values → `422 VALIDATION_ERROR` with `details[]` (`field`, `message`).
- **Pagination:** `limit` (default 20, max 100) + `offset` (default 0); response includes `count`, `limit`, `offset`.
- **Idempotency:** `Idempotency-Key` header supported on order/refund/shipment/invite creation; duplicate key returns the original result. Webhooks are idempotent by provider event ID.
- **Correlation:** responses include `X-Request-Id`; error bodies include `request_id`.

## 3. Authentication and authorization

| Caller | Mechanism | Notes |
|---|---|---|
| Storefront server → Medusa Store API | `x-publishable-api-key` (server-side only) | Scoped to the Klarone sales channel; not a secret but never used for admin actions |
| Storefront server → Medusa internal store routes | `x-klarone-internal-key` shared secret header | Used for `/store/ai/*`, `/store/search`, serviceability. Never exposed to the browser |
| Browser → storefront | Next.js BFF routes under `/api/*`; customer session in httpOnly, Secure, SameSite=Lax cookie | Browser never receives Medusa admin/internal keys |
| Customer | Medusa customer auth (email/password or Google) → JWT held in the httpOnly cookie by the storefront; storefront sends `Authorization: Bearer <token>` to Medusa | Register, login, verification, password reset through Medusa auth routes |
| Guest | No account; cart ID in httpOnly cookie; guest order lookup requires order ID + email | |
| Admin user | Cloudflare Access at `admin.klarone.in` → Medusa admin auth (`/auth/user/emailpass`, bearer token) → server-side RBAC middleware on every `/admin/*` request | UI hides disallowed actions; server enforces (`AUTHORIZATION_SPEC.md`) |
| Webhooks | Provider signature verification (raw body) | No Medusa auth; unsigned/invalid requests rejected |
| Medusa → storefront revalidate | `x-klarone-revalidate-secret` header | `/api/revalidate` only |

- **Customer auth routes (Medusa core, proxied by storefront):** `POST /auth/customer/emailpass`, `POST /auth/customer/emailpass/register`, `POST /auth/customer/emailpass/reset-password`, `POST /auth/customer/emailpass/update`, Google OAuth start (`POST /auth/customer/google`) / callback (`GET /auth/customer/google/callback`), provider list (`GET /auth/customer/providers`), token refresh (`POST /auth/token/refresh`). Verified against Medusa 2.25.1.
  - Storefront session cookie: `klarone_session`, httpOnly, Secure in production, SameSite=Lax, 24 h; the JWT never reaches browser JS.
  - Email/password register flow: actorless register token → `POST /store/customers` (associates customer) → login again for a token carrying the customer actor id. A verification email is sent best-effort (24 h signed link).
  - Google OAuth is enabled only when `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` are all set on the backend; the login/register pages hide the Google button otherwise. Storefront callback is `GET /api/auth/google/callback`, which calls Medusa's `GET /auth/customer/google/callback` (not `/auth/customer/google`).
  - Password reset uses Medusa's `auth.password_reset` event → storefront subscriber emails `${KLARONE_STOREFRONT_URL or site URL}/account/reset-password?token=…` (15 min, single use). Requests always return `202` (no account enumeration).
  - `POST /store/carts/:id/customer` (guest cart merge on login/register) takes a strict empty body `{}` — never send `additional_data`.
- **Admin auth routes:** Medusa admin login/token refresh; no separate password store.
- **No API keys for customers.** The earlier "admin API key + basic auth" idea is replaced by Cloudflare Access + Medusa admin auth + RBAC.

## 4. Medusa core routes used (not redefined here)

The storefront and admin rely on Medusa v2 core routes; custom behaviour is added only where listed in §5–§7.

| Area | Store routes used | Admin routes used |
|---|---|---|
| Catalog | `GET /store/products`, `GET /store/products/:id`, categories, collections, regions | `/admin/products`, `/admin/product-categories`, `/admin/collections`, `/admin/price-lists` |
| Cart & checkout | `POST /store/carts`, `GET /store/carts/:id`, line items add/update/remove, promotions, `POST /store/carts/:id/complete` | `/admin/carts`, `/admin/draft-orders` |
| Shipping & payment | `/store/shipping-options`, `/store/payment-providers`, `/store/payment-collections`, `/store/payment-sessions` | `/admin/shipping-options`, `/admin/fulfillment-sets`, `/admin/payment-collections` |
| Orders & post-purchase | `/store/orders/:id` (authenticated), `/store/returns`, `/store/return-reasons` | `/admin/orders`, `/admin/fulfillments`, `/admin/returns`, `/admin/refunds`, `/admin/claims` |
| Customers & auth | `/store/customers/me`, `/store/customers/me/addresses` | `/admin/customers`, `/admin/customer-groups` |
| Inventory | — | `/admin/inventory-items`, `/admin/stock-locations`, `/admin/reservations` |
| Promotions & tax | — | `/admin/promotions`, `/admin/tax-rates`, `/admin/tax-regions` |
| Files | — | `/admin/uploads` (R2 file provider) |
| Staff | — | `/admin/users`, `/admin/invites` (wrapped by §7 staff routes) |
| Notifications | — | `/admin/notifications` |

## 5. Custom store routes (Medusa, internal)

All routes in this section require `x-klarone-internal-key` (called by storefront server only) unless noted. Per-IP limits are applied in the storefront server layer before calling Medusa.

### 5.1 Search

**`GET /store/search`**

| Param | Type | Notes |
|---|---|---|
| `q` | string | Query text (optional if filters present) |
| `brand`, `cpu_brand`, `gpu_type`, `storage_type`, `os` | string[] | Facet filters (repeatable or comma-separated) |
| `ram_gb`, `storage_gb`, `grade` | string[] | Enum/numeric values |
| `min_price_paise`, `max_price_paise` | integer | |
| `battery_min_pct`, `warranty_min_months`, `screen_min_in`, `screen_max_in`, `weight_max_kg` | number | |
| `in_stock_only` | boolean | Default `true` for storefront |
| `use_case` | string | `gaming` / `student` / `business` / `creator` |
| `sort` | string | `relevance` (default), `price_asc`, `price_desc`, `newest`, `battery_desc` |
| `facets` | boolean | Include facet counts |
| `limit`, `offset` | integer | Pagination |

Response `200`:

```json
{
  "products": [
    {
      "id": "prod_...",
      "variant_id": "variant_...",
      "handle": "dell-latitude-5420-i5-16gb",
      "title": "Dell Latitude 5420",
      "brand": "Dell",
      "model": "Latitude 5420",
      "price_paise": 3499900,
      "mrp_paise": 7299900,
      "grade": "A",
      "battery_health_pct": 92,
      "warranty_months": 6,
      "in_stock": true,
      "thumbnail_url": "https://cdn.klarone.in/...",
      "use_case_tags": ["business", "student"],
      "badges": ["bestseller"]
    }
  ],
  "count": 42,
  "limit": 20,
  "offset": 0,
  "facets": {
    "brand": [{ "value": "Dell", "count": 12 }],
    "ram_gb": [{ "value": 16, "count": 20 }]
  },
  "suggestions": ["gaming laptop", "student laptop under 30000"],
  "zero_result": false
}
```

- Logs anonymised query + result count + clicked product to `search_log` (click reported via storefront outcome/analytics, not this route).
- Zero results → `products: []`, `suggestions[]` (synonyms/popular queries), `zero_result: true`.
- Ranking/fusion details: `SEARCH_SPEC.md`.

### 5.2 AI routes

**`GET /store/ai/config`** — runtime config for the orchestrator.

```json
{
  "kill_switch": false,
  "primary_model": "groq/<model-id>",
  "fallback_model": "groq/<model-id-2>",
  "prompt_version": "v1",
  "daily_token_cap": 500000,
  "daily_cost_cap_usd_micros": 2000000,
  "candidate_pool_limit": 20,
  "top_n": 3
}
```

**`POST /store/ai/candidates`** — deterministic candidate retrieval (no LLM). Returns at most 20 in-stock products.

Request:

```json
{
  "session_id": "ais_...",
  "query_text": "gaming laptop under 50000",
  "constraints": {
    "budget_max_paise": 5000000,
    "budget_min_paise": null,
    "use_cases": ["gaming"],
    "ram_min_gb": 16,
    "storage_min_gb": 512,
    "gpu_required": true,
    "gpu_type": "dedicated",
    "brands": [],
    "weight_max_kg": null,
    "battery_min_pct": null,
    "grades": [],
    "warranty_min_months": null,
    "screen_min_in": null,
    "screen_max_in": null,
    "os": null
  },
  "limit": 20
}
```

Response `200`:

```json
{
  "candidates": [
    {
      "product_id": "prod_...",
      "variant_id": "variant_...",
      "handle": "...",
      "title": "...",
      "brand": "...",
      "model": "...",
      "price_paise": 4899900,
      "mrp_paise": 8999900,
      "grade": "B",
      "battery_health_pct": 88,
      "warranty_months": 6,
      "in_stock": true,
      "use_case_tags": ["gaming"],
      "search_summary": "...",
      "specs": { "cpu": "...", "ram_gb": 16, "storage_gb": 512, "gpu": "RTX 3050", "screen_in": 15.6, "weight_kg": 2.3 },
      "score": 0.87,
      "rank": 1
    }
  ],
  "count": 8,
  "filters_applied": { "budget_max_paise": 5000000, "gpu_required": true, "in_stock": true },
  "total_matching": 8,
  "relaxed_constraints": [],
  "no_match_reason": null
}
```

- `candidates` order is the deterministic ranking (price/use-case/spec fit/grade/battery). The LLM only re-ranks/explains these.
- No candidates → `candidates: []`, `no_match_reason: { "failed_constraints": ["budget_max_paise", "gpu_required"], "relaxation_options": [...] }`.
- Only in-stock variants; prices/specs are read live from the catalog.

**`POST /store/ai/sessions`** — create session.

```json
{ "entry_point": "home", "anon_user_id": "anon_...", "prompt_version": "v1", "primary_model": "groq/<model-id>" }
```
→ `201 { "session_id": "ais_..." }`

**`POST /store/ai/sessions/:sessionId/turns`** — log a completed turn (idempotent on `turn_id` if supplied).

```json
{
  "turn_id": "ait_...",
  "turn_index": 1,
  "user_message_redacted": "...",
  "assistant_message_redacted": "...",
  "extracted_constraints": { "...": "..." },
  "filters_applied": { "...": "..." },
  "candidate_count": 8,
  "candidates": [{ "product_id": "prod_...", "variant_id": "variant_...", "rank": 1, "score": 0.87, "price_paise": 4899900 }],
  "top_product_ids": ["prod_...", "prod_...", "prod_..."],
  "prompt_version": "v1",
  "model_id": "groq/<model-id>",
  "fallback_level": 0,
  "latency_ms": 2140,
  "first_token_ms": 890,
  "tokens_in": 900,
  "tokens_out": 320,
  "estimated_cost_usd_micros": 0,
  "error_code": null,
  "guardrail_flags": []
}
```
→ `201 { "turn_id": "ait_..." }`

**`POST /store/ai/sessions/:sessionId/feedback`** — explicit feedback (proxied from storefront; rate-limited).

```json
{ "turn_id": "ait_...", "product_id": "prod_...", "rating": "down", "reason_codes": ["wrong_budget"], "comment": "..." }
```
→ `201 { "feedback_id": "..." }`

**`POST /store/ai/outcomes`** — outcome event (proxied; accepts `navigator.sendBeacon`).

```json
{ "session_id": "ais_...", "turn_id": "ait_...", "product_id": "prod_...", "event_type": "add_to_cart", "cart_id": "cart_...", "order_id": null, "metadata": {} }
```
→ `202 { "accepted": true }` (unknown session is accepted and dropped; never blocks UX)

### 5.3 Shipping, COD, guest orders, returns, uploads

**`POST /store/shipping/serviceability`** — pincode check + COD eligibility (cached per pincode; rate-limited).

```json
{ "pincode": "400001", "cart_id": "cart_...", "order_value_paise": 3499900 }
```
→ `200`

```json
{
  "pincode": "400001",
  "serviceable": true,
  "city": "Mumbai",
  "state": "Maharashtra",
  "state_code": "27",
  "eta_min_days": 3,
  "eta_max_days": 5,
  "cod": { "available": true, "fee_paise": 9900, "cap_paise": 5000000, "reason": null }
}
```

- Unserviceable → `serviceable: false`, `cod.available: false`, `reason` code.
- COD reasons: `pincode_unserviceable`, `over_cod_cap`, `cart_contains_ineligible_item`.
- Exact cap/fee values are config (`TBD` — OD-005).

**`POST /store/orders/lookup`** — guest order confirmation access.

```json
{ "order_id": "order_...", "email": "buyer@example.com" }
```
→ `200` order summary (status, items, totals, payment method, invoice availability, tracking placeholder) **plus `lookup_token`** (Phase 6; HS256 JWT `{ purpose: "guest_lookup", order_id }`, 30 min TTL, secret `LOOKUP_TOKEN_SECRET || JWT_SECRET`) or `404 NOT_FOUND` (same response for wrong email, rate-limited). The token authenticates guest cancel-request and invoice endpoints only for that order.

**`POST /store/orders/:orderId/cancel-request`** — customer-authenticated or guest lookup token. Body `{ reason, notes? }` → `201 { request_id, status: "requested" }`. Only allowed before dispatch (policy `OD-P02` provisional); duplicate open cancel → `409 CONFLICT` (`details.reason = "already_requested"`). `reason` free-form ≤ 120 chars; `notes` ≤ 1000.

**`POST /store/orders/:orderId/return-request`** — customer-authenticated. Body `{ reason_code, notes?, photo_object_keys?: [] }` → `201 { request_id, status: "requested" }`. `reason_code` enum (`RETURN_REQUEST_REASON_VALUES`); allowed once order is confirmed prepaid/paid or COD confirmed/shipped/delivered/remittance_pending/settled; max 5 photo keys each starting `returns/<orderId>/`; duplicate open return → `409 CONFLICT`.

**`GET /store/orders/:orderId/invoice`** — customer-authenticated (or guest lookup token). → `200 { invoice_number, issued_at, url, expires_at }` (short-lived signed R2 URL, 15 min). `404 NOT_FOUND` when no invoice has been issued yet (COD before confirmation); `409`/`403` as appropriate. Prepaid invoices are issued on order placement; COD invoices on confirmation (`confirmCodOrder`).

**`POST /store/uploads/return-photo`** — returns `{ upload_url, object_key, expires_at }` for a presigned R2 PUT (content-type JPEG/PNG/WebP; max 5 per return request; OD-A06 provisional). Authenticated; customer must own the order; key prefix `returns/<orderId>/`.

### 5.4 Accounts, auth helpers, and order ownership (Phase 6, internal)

All routes require `x-klarone-internal-key`; customer-token routes also require `Authorization: Bearer <customer JWT>` (actor `customer`).

| Method & path | Auth | Purpose → Response |
|---|---|---|
| `GET /store/account/me` | customer token | Profile with `email_verified` → `{ customer }` |
| `GET /store/account/orders` | customer token | Order history summaries (newest first, `?limit=` max 100) → `{ orders }` |
| `GET /store/account/orders/:orderId` | customer token | Order detail + invoice placeholder + `return_requests`, `can_cancel`, `can_return`; `403 FORBIDDEN` for other customers' orders |
| `POST /store/auth/verify-email/request` | customer token | Sends/resends 24 h verification email → `{ already_verified, sent }` |
| `POST /store/auth/verify-email/confirm` | signed token | Body `{ token }` → `{ customer_id, email, verified: true }` |
| `POST /store/auth/google/complete` | actorless auth-identity Bearer token | Links/creates the customer for a first-time Google identity → `{ associated: true, already_associated, customer_id }`; storefront then calls `POST /auth/token/refresh` to get a customer-actor token |

Invoice PDFs live in R2 under `invoices/<FY>/<safe invoice number>.pdf` and are only served via short-lived presigned GET URLs (never public). Provisional seller/GST configuration (`OD-002`, `OD-004`) comes from `KLARONE_SELLER_*`, `KLARONE_GST_*`, `KLARONE_INVOICE_*` env vars; production refuses to issue invoices without explicit seller values (`SELLER_CONFIG_MISSING`).

## 6. Storefront routes (Next.js `/api/*`)

| Method & path | Auth | Purpose | Request → Response |
|---|---|---|---|
| `POST /api/ai/chat` | Public, rate-limited | Stream AI recommendation turn | Body `{ session_id?, message, anon_user_id, entry_point, page_context? }` → streamed UI-message/data events (`text`, `recommendation`, `notice`, `session`, `error`, `done`). `429` JSON before stream starts |
| `POST /api/ai/feedback` | Public, rate-limited | Thumbs up/down | Proxies `/store/ai/sessions/:id/feedback` |
| `POST /api/ai/outcome` | Public, rate-limited | Click/add-to-cart/purchase events | Proxies `/store/ai/outcomes`; `202` |
| `GET /api/search/suggest?q=` | Public, rate-limited | Instant search overlay | Top 5 results + suggestions from `/store/search` |
| `POST /api/auth/login` | Public, rate-limited | Customer login | `{ email, password }` → sets httpOnly `klarone_session` cookie; merges guest cart; `401` on bad credentials |
| `POST /api/auth/register` | Public, rate-limited | Customer registration | `{ email, password, first_name, last_name }` → sets session cookie, merges guest cart, sends verification email (best-effort); duplicate → `409 CONFLICT` |
| `POST /api/auth/logout` | Customer | Clear session | `204` (revokes session + clears cookie) |
| `GET /api/auth/google` + `GET /api/auth/google/callback` | Public | Google OAuth via Medusa | Redirects to Google; callback completes login, merges cart, sets cookie (`/account/login?error=google_failed` on failure); unavailable → redirect with notice |
| `POST /api/auth/forgot-password` / `POST /api/auth/reset-password` | Public, rate-limited | Password reset via email link | Forgot: `{ email }` → `202 { accepted: true }` always (no enumeration). Reset: `{ token, password }` → `200 { reset: true }` |
| `POST /api/auth/verify-email` / `POST /api/auth/verify-email/confirm` | Customer session / public signed token | Resend / confirm email verification | Resend → `{ already_verified, sent }`; confirm `{ token }` → `{ customer_id, email, verified: true }` |
| `GET/POST /api/account/me` | Customer session | Read / update profile (`first_name`, `last_name`, `phone`) | Returns `{ customer }`; updates rate-limited 30/min |
| `GET/POST /api/account/addresses`; `POST/DELETE /api/account/addresses/:id` | Customer session | Address book (via Medusa core `/store/customers/me/addresses`) | Returns `{ addresses }` |
| `GET /api/account/orders` / `GET /api/account/orders/:orderId` | Customer session | Order history / detail with requests + `can_cancel`/`can_return` | Ownership enforced server-side (`403 FORBIDDEN`) |
| `GET /api/account/orders/:orderId/invoice` | Customer session | Signed invoice PDF link | `200 { invoice_number, issued_at, url, expires_at }` |
| `POST /api/account/orders/:orderId/return-request` / `return-photo` | Customer session | Return request / presigned photo upload | `201 { request_id, status }` / `200 { upload_url, object_key, expires_at }` |
| `POST /api/orders/lookup` | Public, rate-limited | Guest lookup (proxied) | `200` summary + `lookup_token`, or generic `404` |
| `GET /api/orders/:orderId/invoice`; `POST /api/orders/:orderId/cancel-request` | Guest lookup token (`Authorization: Bearer`) or customer session | Guest invoice link / cancellation request | `200` signed link / `201 { request_id, status }` |
| `POST /api/revalidate` | Medusa secret | Expire ISR cache tags | `{ tags: string[], paths?: string[] }` → `200 { revalidated: [...] }` |
| `GET /api/health` | Public | Storefront liveness | `200 { status: "ok", version }` |

**AI chat stream contract (design):** the first streamed event is always `session` (with `session_id`), then `text` deltas, then one or more `recommendation` events containing the top-3 cards (rendered from candidate rows: product_id, variant_id, title, price_paise, grade, battery_health_pct, warranty_months, why_it_fits, trade_offs, image_url, handle), optionally `notice` (`fallback` / `kill_switch` / `no_match`), and a final `done` event. Errors before streaming starts return JSON `{ error: { code, message, request_id } }`. Exact wire format is finalized in `AI_SPEC.md`.

## 7. Custom admin routes (Medusa `/admin/*`)

All routes require admin auth + Cloudflare Access + RBAC; every state-changing call writes `audit_log`. Roles in parentheses are the minimum allowed; Super Admin always allowed.

### 7.1 AI workspace (Developer; Analyst aggregate metrics only; Super Admin)

| Method & path | Purpose | Permission |
|---|---|---|
| `GET /admin/ai/sessions` | List sessions; filters `outcome`, `feedback`, `fallback_used`, `entry_point`, `model_id`, `prompt_version`, `from`, `to`, `q`, pagination | `ai.sessions.read` |
| `GET /admin/ai/sessions/:id` | Session detail: messages, turns, candidates snapshot, feedback, outcomes, redacted prompt/context, latency/tokens/cost | `ai.sessions.read` |
| `GET /admin/ai/metrics` | Aggregate metrics: consult count, fallback rate, p95 first-token/latency, feedback ratio, cost/day, conversion | `ai.metrics.read` (Analyst read) |
| `GET /admin/ai/usage` | Daily usage from `ai_usage_daily` (`from`, `to`) | `ai.metrics.read` (Analyst read) |
| `GET /admin/ai/config` / `PATCH /admin/ai/config` | Read/update kill switch, primary/fallback model, caps, active prompt version (confirmation required for kill switch/model switch) | `ai.config.manage` |
| `GET /admin/ai/prompt-versions` / `POST /admin/ai/prompt-versions` / `POST /admin/ai/prompt-versions/:version/activate` | Manage prompt versions | `ai.prompts.manage` |
| `GET /admin/ai/eval-cases` / `POST /admin/ai/eval-cases` | List/create eval cases (manual or from a turn: `{ turn_id, tags?, expected_constraints? }`) | `ai.eval.manage` |
| `PATCH /admin/ai/eval-cases/:id` | Update status (`approved` / `rejected`), tags, expectations | `ai.eval.manage` |
| `POST /admin/ai/eval-cases/export` | Export approved cases as JSONL with `dataset_version`; returns `{ dataset_version, count, object_key }` (or download) | `ai.eval.manage` |
| `GET /admin/ai/eval-runs` / `GET /admin/ai/eval-runs/:id` | List/view eval runs + metrics | `ai.eval.manage` |
| `GET /admin/ai/eval-runs/compare?ids=a,b` | Side-by-side run comparison | `ai.eval.manage` |

- Analyst is limited to the aggregate metrics/usage endpoints (`ai.metrics.read`); session transcripts, eval cases, prompt versions, and config require Developer (`AUTHORIZATION_SPEC.md` §5).

### 7.2 Catalog, refurb, imports, search insights (Catalog Manager; Developer for enrichment + search; Super Admin)

| Method & path | Purpose |
|---|---|
| `GET /admin/catalog/quality` | Products with missing specs/images, untagged, enrichment failed/stale |
| `PATCH /admin/catalog/products/:id/refurb-profile` | Edit product-level refurb profile (specs, tags, summary, accessories, checklist, HSN) |
| `PATCH /admin/catalog/variants/:variantId/refurb-profile` | Edit grade, battery %, cosmetic notes, warranty, serial ref, active flag |
| `POST /admin/catalog/products/:id/enrich` | Re-run enrichment + re-index |
| `GET /admin/catalog/grades` / `POST /admin/catalog/grades` / `PATCH /admin/catalog/grades/:code` | Manage grade definitions |
| `POST /admin/catalog/imports` | Create CSV import job (file already uploaded via `/admin/uploads` or multipart); validates and returns report |
| `GET /admin/catalog/imports` / `GET /admin/catalog/imports/:id` | Import history + row errors |
| `POST /admin/catalog/imports/:id/apply` | Apply validated rows (creates/updates products per OD-F06) |
| `GET /admin/catalog/export` | Export catalog CSV |
| `GET /admin/search/insights?from=&to=` | Top searches, zero-result searches, low-click searches |
| `GET /admin/search/synonyms` / `POST /admin/search/synonyms` / `PATCH /admin/search/synonyms/:id` / `DELETE /admin/search/synonyms/:id` | Manage synonyms |
| `POST /admin/search/reindex` | Bulk reindex all products (`{ scope?: "all" | "stale" | product_ids[] }`) |

### 7.3 Order operations, COD, invoices, refunds (Order Manager — operations; Finance — refunds, invoices, credit notes, remittances; Support — read + notes; Super Admin)

| Method & path | Purpose | Permission / notes |
|---|---|---|
| `GET /admin/orders/queue?status=` | Operational queues: `cod_pending_confirmation`, `ready_to_ship`, `in_transit`, `delivered`, `rto`, `return_requested`, `refund_requested` | `orders.read` |
| `GET /admin/orders/:id/operations` | Order ops detail: payment method, COD state, remittance, returns, refunds, invoices, tracking events, internal notes | `orders.read` |
| `POST /admin/orders/:id/cod/confirm` | Confirm COD order → allowed to ship | `orders.cod.confirm` |
| `POST /admin/orders/:id/cod/cancel` | Cancel COD order (releases stock; audit) | `orders.cod.cancel` |
| `POST /admin/orders/:id/cancel` | Cancel prepaid/COD order before dispatch `{ reason }` (prepaid → refund workflow) | `orders.cancel` |
| `POST /admin/orders/:id/notes` | Add internal note | `orders.notes.write` (Support, Order Manager) |
| `POST /admin/orders/:id/shipments` | Create Shiprocket shipment (label, pickup); `Idempotency-Key` supported | `orders.ship` |
| `POST /admin/orders/:id/return-requests/:requestId/decision` | `{ decision: "approved" | "rejected", note? }` | `orders.returns.decide` |
| `POST /admin/orders/:id/refunds` | Create refund `{ amount_paise, method: "razorpay" | "cod_bank_transfer", reason, payout_reference? }`; Order Manager creates a refund request (`refunds.request`), Finance executes immediately (`refunds.process`); `Idempotency-Key` | `refunds.request` / `refunds.process` |
| `POST /admin/refunds/:id/process` | Finance executes a requested refund (Razorpay refund or COD bank/UPI payout); idempotent | `refunds.process` |
| `GET /admin/cod/remittances` / `POST /admin/cod/remittances` | List/sync Shiprocket remittances | `cod.remittance.manage` (Order Manager, Finance) |
| `POST /admin/cod/remittances/:id/reconcile` | Match remittance to orders `{ order_ids: [], amounts_paise: {} }` | `cod.remittance.manage` |
| `GET /admin/invoices` / `GET /admin/invoices/:id/pdf` | List invoices; get signed PDF URL | `invoices.read` (Support, Order Manager, Finance read) |
| `POST /admin/orders/:id/invoice` | Generate GST invoice if missing (idempotent: returns existing) | `invoices.manage` (Finance only — OD-AU07) |
| `POST /admin/orders/:id/credit-notes` | Issue credit note linked to refund/invoice | `credit_notes.manage` (Finance only) |

### 7.4 Staff, roles, audit log (Super Admin)

| Method & path | Purpose |
|---|---|
| `GET /admin/staff` | List staff + roles + active status |
| `POST /admin/staff/invites` | `{ email, role }` → invite + email; `Idempotency-Key`; 409 if email already staff |
| `POST /admin/staff/invites/:id/resend` / `DELETE /admin/staff/invites/:id` | Resend/revoke invite |
| `PATCH /admin/staff/:userId/role` | Change role `{ role }` (last-Super-Admin protection) |
| `POST /admin/staff/:userId/deactivate` / `POST /admin/staff/:userId/reactivate` | Deactivate (revokes sessions immediately) / reactivate |
| `GET /admin/access/me` | Effective permissions for the signed-in staff user (used by the admin UI to hide/disable actions; server still enforces) |
| `GET /admin/access/permissions` | Role→permission matrix for UI |
| `GET /admin/audit-log` | Filters: `actor_user_id`, `action`, `resource_type`, `resource_id`, `from`, `to`; pagination |

### 7.5 Insights (Analyst, Super Admin)

| Method & path | Purpose |
|---|---|
| `GET /admin/insights/sales?from=&to=` | Orders, revenue (prepaid/COD split), AOV |
| `GET /admin/insights/funnel?from=&to=` | View → search/AI consult → PDP → cart → checkout → purchase |
| `GET /admin/insights/cod?from=&to=` | COD share, RTO rate, remittance status |
| `GET /admin/insights/ai-attribution?from=&to=` | AI consult → add to cart → purchase attribution |
| `GET /admin/insights/export?type=&from=&to=` | CSV export |

## 8. Webhooks

| Route | Provider | Verification | Handled events (initial list; verify against provider docs at integration) | Behaviour |
|---|---|---|---|---|
| `POST /hooks/razorpay` | Razorpay | `X-Razorpay-Signature` HMAC-SHA256 over raw body with webhook secret | `payment.captured`, `payment.failed`, `order.paid`, refund events (`refund.created`/`refund.processed`/`refund.failed`) | Verify → store `webhook_event` → 200 quickly → process via workflow (capture/fail, place order, refund status, emails, invoice) |
| `POST /hooks/shiprocket` | Shiprocket | Token/signature per Shiprocket docs (`TBD` at integration) | Tracking/status updates (shipped, out for delivery, delivered, RTO, COD remittance where supported) | Verify → store `webhook_event` → update fulfillment/order ops → `shipment_event` → customer emails on key transitions |

- Handlers read the **raw body** before JSON parsing; invalid signature → `401 WEBHOOK_SIGNATURE_INVALID` and no side effects.
- Duplicate `(provider, event_id)` → `200 { "duplicate": true }`, no reprocessing.
- Provider retries are expected; handlers return 2xx once the event is durably stored, with heavy work in the worker.
- Exact payload fields are `TBD` and verified at integration (OD-A01); Razorpay event handling is described in `PAYMENT_SPEC.md` §6.4 and Shiprocket tracking/COD lifecycle in `PAYMENT_SPEC.md` §7.

## 9. Error catalogue

Standard error body:

```json
{ "error": { "code": "COD_NOT_ELIGIBLE", "message": "Cash on Delivery is not available for this order.", "details": { "reason": "over_cod_cap" }, "request_id": "req_..." } }
```

| HTTP | Code | Meaning | Client handling |
|---|---|---|---|
| 400 | `VALIDATION_ERROR` | Malformed request / bad JSON / schema failure | Fix request; show field errors |
| 401 | `UNAUTHORIZED` | Missing/invalid session or token | Redirect to login / refresh |
| 403 | `FORBIDDEN` | Authenticated but not permitted (RBAC/ownership) | Show access denied; log |
| 404 | `NOT_FOUND` | Resource missing or not visible to caller | Empty state / generic message |
| 409 | `CONFLICT` | Duplicate (email already staff, duplicate key with different payload, state transition conflict) | Explain + refresh state |
| 422 | `UNPROCESSABLE` | Semantically invalid (e.g. pincode not serviceable, COD not eligible, cart price changed, out of stock) | Show inline message + next action |
| 429 | `RATE_LIMITED` | Limit exceeded | Honour `Retry-After`; show wait message |
| 500 | `INTERNAL_ERROR` | Unexpected failure | Generic error + retry; report to Sentry |
| 503 | `SERVICE_UNAVAILABLE` | Dependency down (LLM, payment, shipping) | Show fallback/notice; retry |
| 401 | `WEBHOOK_SIGNATURE_INVALID` | Webhook signature failed | Provider-side only |
| 429/503 | `AI_RATE_LIMITED` / `AI_UNAVAILABLE` / `AI_KILL_SWITCH` | AI path unavailable | Storefront switches to deterministic results with notice |
| 409/422 | `PAYMENT_FAILED` / `PAYMENT_PENDING` | Payment outcome states | Retry / switch method / pending page |
| 409 | `CART_CHANGED` | Price/stock changed during checkout | Re-confirm cart with user |

## 10. Rate limits (proposed; tune in Phase 4/5)

| Route group | Limit | Scope |
|---|---|---|
| `/api/ai/chat` | 10 messages/min, 60/day | Per IP + global daily token/cost cap + kill switch |
| `/api/ai/feedback`, `/api/ai/outcome` | 60/min | Per IP |
| `/store/search`, `/api/search/suggest` | 60/min | Per IP |
| `/store/shipping/serviceability` | 30/min | Per IP |
| Auth login/register/forgot-password/reset-password/verify-email | 10/min | Per IP + per email throttle (`rl:auth:<name>:ip:<ip>`, `rl:auth:<name>:email:<email>`) |
| Return-photo presign (`/api/account/orders/:orderId/return-photo`) | 30/min | Per IP |
| Account profile/address updates | 30/min | Per IP |
| Checkout order creation | 10/min | Per IP / session |
| Custom admin routes | 300/min per user | Per admin user (RBAC still applies) |
| Webhooks | Not rate-limited; signature-verified and idempotent | Provider |

- `429` responses include `Retry-After` (seconds) and the standard error body.
- Counters live in Upstash Redis with key prefixes (`rl:ai:*`, `rl:search:*`, `rl:auth:*`, `ai:usage:*`).

## 11. Open API decisions

| ID | Decision | Notes |
|---|---|---|
| OD-A01 | Exact Razorpay and Shiprocket webhook event names/payload fields | Confirm against provider docs in Phase 4 |
| OD-A02 | Guest order access: order ID + email lookup vs signed order token | Proposed `POST /store/orders/lookup`; revisit for confirmation page UX |
| OD-A03 | Whether `/store/search` stays internal-only or also accepts the publishable key | Proposed internal-only via storefront |
| OD-A04 | Final rate-limit thresholds | Tune with real traffic/abuse tests |
| OD-A05 | Eval export delivery: R2 download vs committing JSONL to `evals/` | Proposed export artifact + manual/CI sync to repo |
| OD-A06 | Return-photo uploads at MVP | UI mentions optional photos; confirm scope |
| OD-A07 | Insights computation: live queries vs materialized views | Decide in Phase 7 with data volume |
| OD-A08 | AI chat stream wire format (AI SDK UI message stream vs custom SSE events) | Finalize in `AI_SPEC.md` / Phase 5 |

## 12. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | API surface drafted: conventions, auth, Medusa core usage, custom store/admin routes, webhooks, errors, rate limits, open decisions |
