# AUTHORIZATION SPEC: Klarone

**Status:** Approved
**Version:** 0.2
**Last updated:** 2027-01-02

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Role-based access control: 7 staff roles, permission catalogue, role→permission matrix, resource scopes, enforcement architecture, staff lifecycle, audit log, permission tests |
| Source of truth | This document owns authorization rules. `PRD.md` owns requirements (FR-047, FR-048, BR-009); `API_SPEC.md` owns routes; `DATABASE_SCHEMA.md` owns `staff_profile`, `role_permission`, `staff_invite`, `audit_log` |
| Related docs | `PRD.md`, `USER_FLOWS.md` (§4), `API_SPEC.md` (§3, §7), `DATABASE_SCHEMA.md` (§5.4), `TECH_SPEC.md` (§7.8), `TEST_PLAN.md` |

## 2. Principles

- **Least privilege, deny by default.** An admin route with no explicit permission mapping is denied (`403`). Every `/admin/*` route (core and custom) must be mapped to a permission key.
- **Server-side enforcement is authoritative** (FR-048). Hiding/disabling UI is a convenience only; every request is checked again on the server.
- **Staff accounts only by invitation** from a Super Admin (BR-009). There is no public admin signup.
- **One role per staff user at MVP** (multi-role is post-MVP). Super Admin has all permissions.
- **Customers are scoped to their own resources** (ownership checks), not to a staff role. Guests only access order lookups via order ID + email.
- **Every privileged mutation is audited** with who/what/when/before-after (`audit_log`). Denied attempts on sensitive actions are logged too.
- **No direct database access for staff.** All access is through Medusa admin/store APIs with RBAC; only the app/migrator DB roles touch Postgres.
- **Privacy by role:** only roles that need customer/order PII can see it (Support, Order Manager, Finance, Super Admin). Developer sees anonymised AI data; Analyst sees aggregates.

## 3. Actors

| Actor | Description |
|---|---|
| Guest | Unauthenticated visitor: browse, search, AI consult, guest checkout, guest order lookup |
| Customer | Registered buyer: own profile, addresses, orders, invoices, cancel/return requests |
| Super Admin | Owner; full access; manages staff and roles; views audit log |
| Catalog Manager | Products, refurb fields, CSV import, grades, enrichment, search insights/synonyms |
| Order Manager | Order operations: COD confirmation/cancel, shipments, returns decisions, refund requests, remittance reconciliation, internal notes |
| Support Agent | Read-only orders/customers/invoices + internal notes for customer queries |
| Finance | Refund execution, invoices/credit notes, remittances, tax settings; read orders/customers |
| Developer | AI workspace (sessions, evals, prompts, kill switch, model/provider config), search reindex/enrich, synonyms |
| Analyst | Aggregate insights and exports; aggregate AI metrics; no raw customer/order PII or session transcripts |
| System / service | Medusa worker (jobs), webhooks (signature-verified), storefront internal key (internal store routes only) |

## 4. Permission catalogue

Permission keys follow `resource.action`. Scopes: **full** = create/update/execute; **read** = view only; **aggregate** = aggregate metrics/exports only; **request** = can create a request that another role executes.

| Key | Meaning |
|---|---|
| `catalog.read` | View products, variants, inventory, grades, catalog quality |
| `catalog.write` | Create/edit/delete products, variants, prices, stock, refurb fields, images |
| `catalog.import` | Upload/apply CSV imports; export catalog |
| `catalog.grades.manage` | Create/edit grade definitions (thresholds, warranty defaults) |
| `catalog.enrich` | Trigger enrichment/re-index for products |
| `search.insights.read` | View top/zero-result/low-click search reports |
| `search.synonyms.manage` | Create/edit/delete search synonyms |
| `search.reindex` | Trigger bulk reindex |
| `orders.read` | View all orders, order items, customer shipping contact, tracking |
| `orders.notes.write` | Add internal notes to orders/customers |
| `orders.cod.confirm` | Confirm COD orders for fulfilment |
| `orders.cod.cancel` | Cancel COD orders |
| `orders.cancel` | Cancel prepaid/COD orders (with refund workflow where applicable) |
| `orders.ship` | Create Shiprocket shipments/labels/pickups |
| `orders.returns.decide` | Approve/reject return requests |
| `refunds.request` | Create a refund request for Finance |
| `refunds.process` | Execute refunds (Razorpay refund / COD bank-UPI payout) and update refund status |
| `refunds.read` | View refund records/status |
| `cod.remittance.manage` | Record/sync/reconcile COD remittance batches |
| `invoices.read` | View invoices and download PDFs |
| `invoices.manage` | Generate/cancel invoices, manage invoice numbering settings |
| `credit_notes.manage` | Issue credit notes linked to invoices/refunds |
| `customers.read` | View customer records, contact details, addresses, order history |
| `customers.notes.write` | Add internal notes to customer records |
| `customers.manage` | Edit/anonymise customer records (privacy requests) |
| `ai.sessions.read` | View AI session explorer, transcripts (redacted), candidates, metrics detail |
| `ai.metrics.read` | View aggregate AI metrics (consult count, fallback rate, latency, cost, attribution) |
| `ai.eval.manage` | Create/approve eval cases, export datasets, trigger/import/compare eval runs |
| `ai.prompts.manage` | Create/activate prompt versions |
| `ai.config.manage` | Toggle kill switch, switch models/providers, set caps |
| `staff.read` | View staff list, roles, invites |
| `staff.manage` | Invite staff, change roles, deactivate/reactivate, revoke invites |
| `audit.read` | View audit log |
| `roles.read` | View the full role→permission matrix |
| `insights.read` | View aggregate sales/funnel/COD/AI-attribution insights |
| `insights.export` | Export aggregate insights (CSV) |
| `settings.read` | View store policies/settings (COD cap/fee, shipping, etc.) |
| `settings.manage` | Edit store policies/settings (COD cap/fee, shipping, store config) |
| `tax.settings.manage` | Edit tax settings (GST rates/configuration) |
| `integrations.manage` | Manage integration credentials/settings (Razorpay, Shiprocket, Resend, LLM keys) — Super Admin only |

## 5. Role → permission matrix

Legend: ✅ full · R read-only · Agg aggregate only · Req request-only · — none. Super Admin has every permission.

| Permission | Super Admin | Catalog Mgr | Order Mgr | Support | Finance | Developer | Analyst |
|---|---|---|---|---|---|---|---|
| `catalog.read` | ✅ | ✅ | R | R | R | R | R |
| `catalog.write` | ✅ | ✅ | — | — | — | — | — |
| `catalog.import` | ✅ | ✅ | — | — | — | — | — |
| `catalog.grades.manage` | ✅ | ✅ | — | — | — | — | — |
| `catalog.enrich` | ✅ | ✅ | — | — | — | ✅ | — |
| `search.insights.read` | ✅ | ✅ | — | — | — | ✅ | R |
| `search.synonyms.manage` | ✅ | ✅ | — | — | — | ✅ | — |
| `search.reindex` | ✅ | ✅ | — | — | — | ✅ | — |
| `orders.read` | ✅ | — | ✅ | R | R | — | — |
| `orders.notes.write` | ✅ | — | ✅ | ✅ | — | — | — |
| `orders.cod.confirm` | ✅ | — | ✅ | — | — | — | — |
| `orders.cod.cancel` | ✅ | — | ✅ | — | — | — | — |
| `orders.cancel` | ✅ | — | ✅ | — | — | — | — |
| `orders.ship` | ✅ | — | ✅ | — | — | — | — |
| `orders.returns.decide` | ✅ | — | ✅ | — | — | — | — |
| `refunds.request` | ✅ | — | Req | — | — | — | — |
| `refunds.process` | ✅ | — | — | — | ✅ | — | — |
| `refunds.read` | ✅ | — | R | R | ✅ | — | — |
| `cod.remittance.manage` | ✅ | — | ✅ | — | ✅ | — | — |
| `invoices.read` | ✅ | — | R | R | ✅ | — | — |
| `invoices.manage` | ✅ | — | — | — | ✅ | — | — |
| `credit_notes.manage` | ✅ | — | — | — | ✅ | — | — |
| `customers.read` | ✅ | — | R | R | R | — | — |
| `customers.notes.write` | ✅ | — | ✅ | ✅ | — | — | — |
| `customers.manage` | ✅ | — | — | — | — | — | — |
| `ai.sessions.read` | ✅ | — | — | — | — | ✅ | — |
| `ai.metrics.read` | ✅ | — | — | — | — | ✅ | R |
| `ai.eval.manage` | ✅ | — | — | — | — | ✅ | — |
| `ai.prompts.manage` | ✅ | — | — | — | — | ✅ | — |
| `ai.config.manage` | ✅ | — | — | — | — | ✅ | — |
| `staff.read` | ✅ | — | — | — | — | — | — |
| `staff.manage` | ✅ | — | — | — | — | — | — |
| `audit.read` | ✅ | — | — | — | — | — | — |
| `roles.read` | ✅ | — | — | — | — | — | — |
| `insights.read` | ✅ | — | — | — | — | — | ✅ |
| `insights.export` | ✅ | — | — | — | — | — | ✅ |
| `settings.read` | ✅ | — | R | — | R | — | — |
| `settings.manage` | ✅ | — | — | — | — | — | — |
| `tax.settings.manage` | ✅ | — | — | — | ✅ | — | — |
| `integrations.manage` | ✅ | — | — | — | — | — | — |

**Role summaries (allowed highlights / explicit denials)**

| Role | Can | Cannot |
|---|---|---|
| **Super Admin** | Everything, including staff, roles, audit log, integrations, settings | — (last Super Admin cannot be demoted/deactivated) |
| **Catalog Manager** | Catalog CRUD, CSV import/export, grades, enrichment, search insights/synonyms/reindex | Orders, customers, refunds, invoices, AI config/sessions, staff, audit |
| **Order Manager** | Orders read/write, COD confirm/cancel, shipments, return decisions, notes, refund **requests**, remittance reconciliation, catalog/settings read | Execute refunds, credit notes/invoices, AI config, staff, audit |
| **Support Agent** | Orders/customers/invoices/refunds read, add internal notes | Any state change on orders/refunds, catalog write, AI, staff, audit |
| **Finance** | Process refunds, invoices/credit notes, remittance reconciliation, tax settings, orders/customers/refunds read | Catalog write, order fulfilment, AI config/sessions, staff, audit |
| **Developer** | AI sessions/evals/prompts/config/kill switch, AI metrics, search reindex/enrich/synonyms, catalog read | Orders, customers, refunds/invoices, staff, audit, store settings |
| **Analyst** | Aggregate insights + exports, aggregate AI/search metrics, catalog read | Raw orders/customers, AI session transcripts, any write action, staff, audit |

- **Own effective permissions:** every authenticated admin can read their own permission set via `GET /admin/access/me` (`API_SPEC.md` §7.4) so the UI can hide/disable actions; the server still enforces every request.
- `roles.read` (full matrix) is Super Admin only; the staff management UI uses `/admin/access/permissions` under Super Admin.

## 6. Non-staff access rules

| Caller | Scope | Enforcement |
|---|---|---|
| Guest | Browse/search/AI consult, cart, guest checkout, order lookup | Public routes + rate limits; order lookup requires order ID + email, returns generic 404 otherwise |
| Customer | Own profile, addresses, own orders/invoices, own cancel/return requests | Session auth + ownership check (`order.customer_id = session.customer_id`) on every `/store` customer route and `/api/auth/*` |
| Storefront server (internal) | `/store/search`, `/store/ai/*`, `/store/shipping/serviceability`, internal lookups | `x-klarone-internal-key` shared secret; never shipped to browser |
| Medusa → storefront | `/api/revalidate` | `x-klarone-revalidate-secret` |
| Webhooks (Razorpay, Shiprocket) | `/hooks/*` only | Raw-body signature verification; idempotency table; no user context |
| Medusa worker/system | Jobs, emails, invoices, enrichment | Internal; audit entries use actor = `system` where relevant |
| Customer data access | Support/Order/Finance/Super see only what their permission allows; Developer/Analyst/Catalog see none | Role matrix + API response shaping (no PII in AI/session/insight payloads) |

- **Customer ownership checks are not role-based:** a customer can never read another customer's order, invoice, address, or return request, even by guessing IDs. Storefront routes validate ownership against the authenticated customer; guest access uses the lookup flow only.
- **Presigned URLs** (invoice PDF, return-photo upload) are short-lived and scoped to one object.

## 7. Enforcement architecture

```
Browser (staff) → Cloudflare Access (admin.klarone.in) → Medusa admin auth → RBAC middleware → handler → audit log
Browser (customer) → Next.js BFF (/api/*) → Medusa Store API + ownership checks
Storefront server → internal key → Medusa custom store routes (AI/search/serviceability)
Providers → signature verification → /hooks/*
```

1. **Edge:** Cloudflare Access protects `admin.klarone.in` and `admin.staging.klarone.in` (email allowlist / SSO + MFA policy). Direct API calls still hit Medusa auth + RBAC, so Access is defense-in-depth, not the only gate.
2. **Authentication:** Medusa admin auth (email/password) issues the admin session/token. Customer auth uses Medusa customer auth via the storefront BFF (httpOnly cookie).
3. **RBAC middleware:** every `/admin/*` request resolves the admin user → `staff_profile.role` → `role_permission` set, and checks the route's required permission key. Custom routes declare their permission explicitly; core Medusa admin routes are mapped in one central route→permission table (or via Medusa's native RBAC if the pinned version supports it — OD-AU01).
4. **Default deny:** middleware rejects any `/admin/*` route missing from the route→permission table. A CI test asserts every registered admin route has a mapping.
5. **Resource-level checks:** in addition to permission keys, handlers enforce invariants (e.g., last Super Admin cannot be demoted/deactivated; refund amount ≤ paid amount; refund cannot be processed twice).
6. **Response shaping:** list/detail endpoints return only fields the role needs (e.g., Analyst endpoints never include customer contact fields; Developer session payloads are redacted).
7. **Errors:** `401 UNAUTHORIZED` (not logged in/expired), `403 FORBIDDEN` (generic message, no resource details). Denied attempts on sensitive actions are logged.
8. **UI:** admin UI calls `/admin/access/me` and hides/disables disallowed navigation and actions; this is never relied on for security.

**Enforcement points in Medusa v2 (implementation notes, Phase 7):**
- Custom RBAC module (`access`) stores `staff_profile`, `role_permission`, `staff_invite`, `audit_log`. Role permissions are seeded from shared `ROLE_PERMISSIONS` by migration.
- A single custom middleware `adminAccessMiddleware` (`src/lib/access.ts`) is registered on `/admin/*`. It owns authentication/authorization: all custom admin route handlers declare `export const AUTHENTICATE = false` so Medusa's route-loader auto-auth is bypassed. The middleware accepts the Medusa admin session (`req.session.auth_context`, `actor_type = "user"`) or an HS256 bearer JWT (`actor_type = "user"`, `actor_id`, signed with `JWT_SECRET`), sets `req.auth_context`, enforces the 300/min per-admin-user rate limit, loads the active `staff_profile` + `role_permission` rows (falling back to shared role defaults if rows are missing), and resolves method+path through the central table `src/lib/admin-routes.ts`.
- Route→permission resolution is default deny: any `/admin/*` route/method not matched by a rule returns `403 FORBIDDEN`. `requirePermission`-style per-handler checks are not relied on; the middleware also handles custom admin routes (e.g. `POST /admin/orders/:id/refunds` maps to the refund create rule, settings tax to `tax.settings.manage`). `GET /admin/staff/invites/accept` and `POST /admin/staff/invites/accept` are the only pre-auth rules (`invite_accept`).
- Core admin routes are mapped in the same table (e.g. `POST /admin/products*` → `catalog.write`; `POST /admin/refunds*` → `refunds.process`); successful mutating core routes get a generic `admin.core_mutation` audit row from the middleware.
- Errors use the standard body (`{ error: { code, message, details?, request_id } }`): `401 UNAUTHORIZED`, `403 FORBIDDEN`. Denied requests write `access.denied` audit rows (with `before_state`/`after_state` metadata, no request body secrets).
- `apps/backend/tests/admin-routes.test.mjs` is the CI route-inventory test: it scans every custom route file plus the installed Medusa core admin routes (~257 files), asserts each method+path has a mapping, exercises representative permission checks, fail-closed behavior, and the public invite-accept exception.
- Native Medusa RBAC was not used; custom middleware was chosen (OD-AU01 resolved).

## 8. Staff lifecycle

### 8.1 Invite and onboarding (FR-047)

1. Super Admin opens **Staff & Roles → Invite**, enters email + role → `POST /admin/staff/invites` (`Idempotency-Key` supported; `409 CONFLICT` if the email is already staff or an active invite is pending). Audits `staff.invite_created`.
2. System creates `staff_invite` (`invt_*`) with a single-use SHA-256 hashed token, 72 h expiry (OD-AU03 resolved; plaintext token never stored), sends the invite email (`staff_invite` notification template, mock-logged when Resend is not configured), and writes the audit entry (email only — no token/token_hash in `audit_log`).
3. Invitee opens `GET /admin/staff/invites/accept?token=…` — a public backend HTML page (pre-auth, `Cache-Control: no-store`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; hidden token input). The form POSTs JSON to `POST /admin/staff/invites/accept` with `{ token, password, display_name? }`. The handler validates token state, creates the Medusa admin user + `emailpass` credential, and creates an active `staff_profile` (`is_active = true`). Returns `201 { user_id, email, role, display_name, message }`. Error reasons: missing/invalid token `401 UNAUTHORIZED` (`invite_invalid`), already used `409 CONFLICT` (`invite_used`), revoked `401 UNAUTHORIZED` (`invite_revoked`), expired `422 UNPROCESSABLE` (`invite_expired`), weak/mismatched password `400 VALIDATION_ERROR`.
4. Invitee logs in through Cloudflare Access (if required by policy) + Medusa admin login (`admin.klarone.in/app`).
5. Invite expires → Super Admin can resend (new token + expiry) or revoke (pending invites only). Accepted/revoked/expired tokens cannot be reused. Email already a staff member → `409 CONFLICT`.

### 8.2 Role change

- Super Admin only (`PATCH /admin/staff/:userId/role`). Takes effect on the user's next request (permission cache invalidated immediately).
- **Last Super Admin protection:** cannot demote or deactivate the only active Super Admin (enforced transactionally).
- A Super Admin can change their own role only if another active Super Admin exists.
- Audit entry records before/after roles.

### 8.3 Deactivation and offboarding

- Super Admin deactivates a user → `staff_profile.is_active = false` (checked on every request by `adminAccessMiddleware`, so revocation is immediate; no separate server-side session table), Cloudflare Access entry removed, audit entry written (`staff.deactivated`).
- Deactivated users get `401/403` on any request, including in-flight tokens.
- Reactivation re-enables the profile (`staff.reactivated`) and login with the existing Medusa credential (new invite/password flow if needed).
- Leaving staff: deactivate + rotate any shared secrets the role had access to.

### 8.4 Session rules

- Admin sessions are Medusa admin sessions/tokens; logout revokes the session.
- Idle/absolute session timeout: Medusa defaults at MVP; explicit idle timeout `TBD` (OD-AU04).
- Login attempts rate-limited per IP + email (10/min proposed) with backoff; repeated failures logged/alerted.
- **MFA:** enforced at the edge via Cloudflare Access policy (SSO or one-time PIN MFA) for all staff, at minimum Super Admin, Finance, and Developer. Native Medusa MFA is `TBD` (OD-AU02).

## 9. Authentication and credential rules

- **Password policy (OD-AU05 resolved):** minimum 12 characters and must not equal the email address; breached-password-list check not implemented at MVP (revisit if integrated); no forced periodic rotation; unique per staff user. Enforced on invite acceptance (`400 VALIDATION_ERROR`).
- **No shared accounts.** Every staff member gets their own login (audit requires attribution).
- **Secrets:** integration secrets (`integrations.manage`) are never displayed back in full (masked); changes audited without logging the secret value.
- **Cloudflare Access** is the only "network gate"; there is no static IP allowlist (staff work from dynamic networks). Replaces the earlier "basic auth + IP allowlist" idea.
- Customer passwords are handled by Medusa auth (hashed); storefront never stores them.

## 10. Audit log

**Logged events (minimum):**
- Staff: invite created/resent/revoked, invite accepted, role changed, user deactivated/reactivated.
- Catalog: product created/deleted, price or MRP changed, refurb fields changed, grade definitions changed, CSV import applied, bulk reindex.
- Orders: cancellation, COD confirm/cancel, shipment created, return decision, internal note? (notes may be logged as activity), refund requested/processed/failed, remittance reconciled, invoice generated/cancelled, credit note issued.
- AI: kill switch toggled, model/provider changed, prompt version activated, caps changed, eval case exported.
- Search: synonym created/updated/deleted.
- Settings: COD cap/fee, shipping, tax settings, integration settings changed.
- Access: denied attempts on sensitive actions (e.g., refund, staff change, AI config).

**Fields:** `id` (`aud_*` text), `actor_user_id`, `actor_role`, `action`, `resource_type`, `resource_id`, `before_state`, `after_state` (secrets redacted/masked), `ip_hash`, `request_id`, `created_at`.

**Implemented events (Phase 7):** `staff.invite_created`, `staff.invite_resent`, `staff.invite_revoked`, `staff.invite_accepted`, `staff.role_changed`, `staff.deactivated`, `staff.reactivated`; `order.cod_confirmed`, `order.cod_cancelled`, `order.cancelled`, `order.note_added`, `order.return_request_decided`, `order.refund_requested`, `order.refund_processed`, `order.shipment_created`; `invoice.generated`, `invoice.cancelled`, `credit_note.issued`; `customer.note_added`; `cod.remittance_recorded`, `cod.remittances_synced`, `cod.remittance_reconciled`; `catalog.grade_created|updated|deleted`, `catalog.product_profile_updated`, `catalog.variant_profile_updated`, `catalog.import_created|applied`, `catalog.exported`, `catalog.product_enriched`; `search.synonym.created|updated|deleted`, `search.reindexed`; `ai.kill_switch_toggled`, `ai.model_changed`, `ai.config_updated`, `ai.prompt_version_created`, `ai.prompt_version_activated`, `ai.eval_case_created`, `ai.eval_case_updated`, `ai.eval_cases_exported`; `settings.cod_updated`, `settings.policies_updated`, `settings.tax_updated`; `insights.exported`; `access.denied`; `admin.core_mutation` (generic core mutation).

**Rules:** append-only (no update/delete via API or UI); viewer `GET /admin/audit-log` requires `audit.read` (Super Admin; Developer/Analyst denied) with filters `actor_user_id`, `action`, `resource_type`, `resource_id`, `from`, `to` (IST) + pagination (default 50, max 200); retention 1 year proposed (OD-AU06); writes happen in the same transaction/flow as the mutation where practical; secret-bearing values (`token`, `token_hash`, `password`, integration secrets) are never written and before/after JSON is expandable in the viewer.

## 11. Permission tests (summary; full detail in `TEST_PLAN.md`)

- **Route inventory:** every `/admin/*` route has a declared permission; unmapped route → denied.
- **Role matrix tests:** for each of the 7 roles, representative allow/deny checks generated from §5; UI-hidden actions still denied server-side.
- **Escalation tests:** Catalog Manager → refund/staff/AI config denied; Order Manager → refund execution/invoices/staff denied; Support → any mutation denied; Finance → AI config/staff/catalog write denied; Developer → orders/customers/refunds/staff/audit denied; Analyst → raw orders/customers/AI transcripts/writes denied.
- **Super Admin invariants:** last Super Admin cannot be demoted/deactivated; role change takes effect on next request; deactivation revokes sessions immediately.
- **Invites:** expired/revoked/reused token rejected; duplicate email rejected; no public admin signup.
- **Customer ownership:** customer A cannot read/modify customer B's order, invoice, address, or return request; guest lookup with wrong email returns 404; presigned URLs expire.
- **Service/internal:** internal store routes reject requests without `x-klarone-internal-key`; browser bundle contains no internal/admin keys; `/api/revalidate` rejects wrong secret.
- **Webhooks:** unsigned/invalid signature rejected with no side effects.
- **Audit:** each privileged mutation produces an audit row with actor, before/after; audit log has no delete/update path.
- **Edge:** Cloudflare Access bypass attempt (direct API) still requires Medusa auth + RBAC.

## 12. Open decisions

| ID | Decision | Notes |
|---|---|---|
| OD-AU01 | Use Medusa v2 native RBAC/permissions vs custom middleware (or hybrid) | **Resolved (Phase 7):** custom `adminAccessMiddleware` + central route table `lib/admin-routes.ts`, `AUTHENTICATE = false` on custom admin routes, default deny, CI route-inventory test |
| OD-AU02 | Native Medusa MFA vs Cloudflare Access MFA/SSO for staff | Open — proposed Cloudflare Access at MVP; native MFA post-MVP |
| OD-AU03 | Staff invite expiry duration | **Resolved (Phase 7):** 72 h TTL (resend issues a new token + expiry) |
| OD-AU04 | Admin session idle/absolute timeout | Open — Medusa defaults at MVP; tune |
| OD-AU05 | Exact password policy | **Resolved (Phase 7):** min 12 chars, must differ from email; breach-list check not implemented |
| OD-AU06 | Audit log retention and tamper-evidence approach | Open — proposed 1 year, append-only; ties `DATABASE_SCHEMA.md` OD-D05 |
| OD-AU07 | Whether Order Manager may generate invoices or only Finance | **Resolved (Phase 7):** Finance only (`invoices.manage`); Order Manager can read (`invoices.read`) but not generate/cancel |
| OD-AU08 | Whether Support can download invoice PDFs | **Resolved (Phase 7):** yes, Support has read-only `invoices.read` (PDF signed URL) |
| OD-AU09 | Cloudflare Access identity provider (one-time PIN vs Google Workspace) | Open — setup decision before staging admin use |
| OD-AU10 | Multi-role staff accounts | **Resolved (Phase 7):** one role per user; multi-role post-MVP |

## 13. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Authorization spec drafted: permission catalogue, 7-role matrix, non-staff scopes, enforcement architecture, staff lifecycle, sessions, audit log, permission tests, open decisions |
| 2027-01-02 | 0.2 | Phase 7 implementation notes: custom `adminAccessMiddleware` + `lib/admin-routes.ts`, `AUTHENTICATE = false`, public invite accept page/flow, 72 h invite TTL, immediate deactivation, implemented audit events, password policy, OD-AU01/03/05/07/08/10 resolved |
