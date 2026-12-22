# PAYMENT SPEC: Klarone

**Status:** Approved
**Version:** 0.1
**Last updated:** 2026-12-22

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Payment methods, checkout lifecycle, state machines, Razorpay + COD flows, webhooks, refunds, COD remittance/RTO, GST invoices/credit notes, reconciliation, security, testing |
| Source of truth | This document owns payment, COD, refund, and invoicing behaviour. `DATABASE_SCHEMA.md` owns the tables; `API_SPEC.md` owns endpoint/webhook contracts; `PRD.md` owns business rules |
| Related docs | `PRD.md` (FR-020–FR-027, FR-043, FR-044, BR-003–BR-006), `USER_FLOWS.md` (J-03–J-05, J-09), `TECH_SPEC.md` (§7.4–7.5), `API_SPEC.md` (§5.3, §7.3, §8), `DATABASE_SCHEMA.md` (§5.5), `AUTHORIZATION_SPEC.md` |

## 2. Scope and principles

**Methods at MVP**
- **Prepaid via Razorpay:** UPI, credit/debit cards, netbanking (wallets/EMI deferred).
- **Cash on Delivery (COD):** custom Medusa workflow; courier collects cash + fee and delivery OTP; remittance via Shiprocket.

**Principles**
- **Server-side money:** all amounts come from Medusa cart/order totals; the browser never sets price or amount. Razorpay orders are created server-side.
- **Webhook is the source of truth** for payment capture, failure, and refund status; browser return handlers are UX only and always re-verified server-side.
- **Idempotent everywhere:** duplicate webhooks, double submits, and retries must never double-place orders, double-capture, or double-refund (FR-026).
- **No SMS at MVP:** email-only notifications; COD delivery OTP is handled by the courier (FR-033, `TECH_STACK.md` D-04).
- **Honest totals:** prices are INR and GST-inclusive (BR-002); shipping and COD fee are shown before order placement (BR-003).
- **Refund to source:** prepaid refunds go back to the original payment method via Razorpay; COD refunds are paid by bank/UPI transfer (RazorpayX or manual) — never cash (BR-004).
- **Every order gets a GST invoice; every post-invoice refund gets a credit note** (BR-005, FR-044). Tax rate and margin-scheme applicability are `TBD — confirm with CA` (OD-002).
- **Card data never touches Klarone servers:** Razorpay hosted checkout (PCI scope SAQ-A).

## 3. Actors and responsibilities

| Actor | Responsibility |
|---|---|
| Customer / Guest | Chooses address, pincode, payment method; pays online or on delivery; requests cancellation/return/refund |
| Medusa payment module (Razorpay provider) | Creates payment sessions/orders, verifies signatures, captures/refunds, records payment state |
| Storefront checkout UI | Collects address + GSTIN, checks pincode/COD eligibility, opens Razorpay checkout, shows totals/errors |
| Order Manager | Confirms/cancels COD orders, creates Shiprocket shipments, handles RTO/returns, initiates/requests refunds |
| Finance | Processes refunds, issues credit notes, ensures invoices/GST, reconciles Razorpay and COD remittances |
| Super Admin | Full access; manages policies/caps/fees and staff roles |
| Medusa worker | Sends emails, generates invoice/credit-note PDFs, syncs Shiprocket, runs auto-cancel/expiry jobs, processes webhooks |
| Razorpay | Payment processing, webhooks, refunds, settlements |
| Shiprocket | Pincode serviceability, labels/pickup, tracking, COD collection, COD remittance |

## 4. Payment methods and eligibility

| Method | Provider | Eligibility | Fee / pricing | Settlement |
|---|---|---|---|---|
| UPI | Razorpay | All serviceable pincodes | No Klarone fee; Razorpay txn fee (verify current rates) | Razorpay settlement |
| Cards (credit/debit) | Razorpay | All serviceable pincodes | No Klarone fee; Razorpay txn fee (~2%, verify) | Razorpay settlement |
| Netbanking | Razorpay | All serviceable pincodes | No Klarone fee; Razorpay txn fee | Razorpay settlement |
| Cash on Delivery | Shiprocket courier | Serviceable pincode **and** order total ≤ COD cap **and** risk rules pass (if any) | COD fee added at checkout (value `TBD` — OD-005); shown before placement | Courier collects → Shiprocket remittance |

**COD rules**
- COD cap and fee are admin-configurable settings (`TBD` values — OD-005). The fee is added to the order total and shown at checkout before placement.
- COD is hidden with a clear reason when not eligible: `pincode_unserviceable`, `over_cod_cap`, or item ineligible.
- Pincode serviceability + COD eligibility come from `POST /store/shipping/serviceability` (cached per pincode; order-value check applied per cart).
- Delivery OTP is collected by the courier; Klarone does not send SMS OTPs.

## 5. Shared checkout flow

1. **Cart validation:** live price, stock, and variant availability are re-checked; changed/unavailable items are flagged before payment.
2. **Contact & address:** full name, 10-digit phone, email, 6-digit pincode, address lines, city/state (auto-filled where possible); optional business GSTIN + legal name (validated 15-character format) stored in `order_tax_details` for the invoice.
3. **Serviceability:** pincode checked via Shiprocket (cached); delivery estimate and COD eligibility returned.
4. **Shipping option:** available Shiprocket options/rate shown (free/charged policy `TBD`).
5. **Totals** (all INR, GST-inclusive where applicable):

| Line | Notes |
|---|---|
| Item total | Sum of selling prices (GST-inclusive) |
| Discount | Coupon/promotion via Medusa |
| Shipping | If charged (policy `TBD`) |
| COD fee | Only for COD (shown before placement) |
| **Grand total** | Payable online or on delivery |
| Payable now / payable on delivery | Prepaid: full total now. COD: 0 now, grand total on delivery |

6. **Place order / Pay securely:** button disabled while pending; one checkout attempt per idempotency key; address + price snapshot captured at order creation.
7. **Result:** success → order confirmation page; pending → pending page with refresh/status; failure → inline error with retry or switch-to-COD option (if eligible).

## 6. Prepaid (Razorpay) lifecycle

### 6.1 Integration setup

- Razorpay account + KYC approved before go-live; separate test and live keys.
- Env vars (names only): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (set in Railway/Fly/Vercel env, never committed).
- Medusa v2 payment provider: community plugin if v2-compatible, otherwise a custom Razorpay payment provider module (OD-T04 / `TECH_STACK.md`).
- Storefront uses Razorpay Checkout.js with a server-created `order_id`; `key_id` is public; the secret never reaches the browser.
- Webhook endpoint: `POST https://api.klarone.in/hooks/razorpay` (test URL on staging).
- Recommended Razorpay setting: **auto-capture** on successful payment; exact dashboard settings verified at integration (OD-P08).

### 6.2 Flow

```mermaid
sequenceDiagram
    participant C as Customer
    participant SF as Storefront
    participant MD as Medusa API
    participant RZ as Razorpay
    participant WK as Medusa worker
    participant RS as Resend

    C->>SF: Checkout -> Pay online
    SF->>MD: Revalidate cart + create payment session (server-side)
    MD->>RZ: Create Razorpay order (amount from Medusa totals)
    RZ-->>MD: order_id
    MD-->>SF: Payment session (order_id, key_id)
    C->>RZ: Complete payment (UPI / card / netbanking)
    RZ-->>SF: Checkout callback (payment_id, order_id, signature)
    SF->>MD: Verify signature + complete cart
    RZ-->>MD: Webhook /hooks/razorpay (payment.captured / order.paid)
    MD->>MD: Verify + store webhook_event (idempotent) -> capture -> place order -> reserve stock
    MD->>WK: order.placed event
    WK->>RS: Order confirmation + payment receipt
    WK->>WK: Generate GST invoice PDF -> R2
    SF-->>C: Order confirmation page (order ID, invoice, tracking placeholder)
```

- **Two completion paths, one result:** the browser callback and the webhook can each complete the order; both call the same idempotent workflow keyed by payment/order IDs, so the order is placed exactly once.
- **Amount integrity:** amount = Medusa grand total at order creation; if the cart changed between session creation and capture, the cart is revalidated before completion.
- **Stock:** reserved at order placement; released on payment expiry/failure/cancellation (BR-006).
- **Order confirmation email** is sent for every placed order; **payment receipt email** for online payments (FR-027).

### 6.3 Payment and order states (prepaid)

```mermaid
stateDiagram-v2
    [*] --> pending_payment: checkout started
    pending_payment --> paid: webhook payment.captured / order.paid
    pending_payment --> payment_failed: webhook payment.failed
    pending_payment --> expired: session/stock expiry
    payment_failed --> pending_payment: retry (new session)
    payment_failed --> cancelled: customer abandons / switches to COD
    expired --> cancelled: stock released
    paid --> confirmed: order placed
    confirmed --> shipped: Shiprocket shipment
    shipped --> delivered: tracking webhook
    confirmed --> cancelled: customer cancel before dispatch
    paid --> refund_pending: cancel / payment mismatch
    delivered --> return_requested: customer request
    return_requested --> returned: approved + received
    returned --> refunded: refund processed
    cancelled --> refunded: prepaid refund processed
    refund_pending --> refunded: refund processed
    refunded --> [*]
```

| State | Meaning | Stock | Customer email |
|---|---|---|---|
| `pending_payment` | Payment session active; awaiting Razorpay outcome | Reserved during checkout (expires) | — |
| `payment_failed` | Razorpay reported failure | Released/expiring | Payment failed (retry/COD option) |
| `expired` | Payment/session/stock reservation timed out | Released | Optional (TBD) |
| `paid` / `confirmed` | Payment captured and order placed | Reserved | Order confirmation + payment receipt |
| `shipped` / `delivered` | Fulfilment updates from Shiprocket | — | Shipped + tracking; Delivered |
| `cancelled` | Cancelled before dispatch | Released | Cancellation + refund status |
| `return_requested` / `returned` / `refunded` | Post-delivery return/refund | Restocked after QC | Return status; refund/credit note |

### 6.4 Webhook handling

| Step | Rule |
|---|---|
| Verification | Read **raw body**; verify `X-Razorpay-Signature` = HMAC-SHA256(raw body, webhook secret) using timing-safe compare; reject invalid with `401 WEBHOOK_SIGNATURE_INVALID` and no side effects |
| Idempotency | Event key = provider event ID header (fallback: payload event ID) stored in `webhook_event` unique `(provider, event_id)`; duplicates return `200 {duplicate:true}` |
| Persistence | Store event payload + status before processing; return 2xx quickly; heavy work (emails, invoice) runs in worker |
| State transitions | Only valid transitions are applied (state machine); out-of-order events are stored and reconciled against current order/payment state |
| Events (initial list, verify names at integration — OD-P08) | `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed` |
| Effects | Capture/fail payment; place order once; reserve/release stock; update refund status; trigger emails/invoice/credit note; write audit entry for manual reconciliation |

### 6.5 Failure, pending, and edge cases

| Scenario | Behaviour |
|---|---|
| Payment failed | Order not placed/kept pending; customer sees clear message; can retry (new session) or switch to COD if eligible |
| Payment pending (e.g., UPI awaiting approval) | Pending page with status refresh; webhook resolves; no duplicate order |
| Browser closed before redirect | Webhook still completes the order; confirmation email + lookup page work |
| Duplicate webhook | Idempotent 200; no duplicate order/email/invoice |
| Webhook arrives before browser callback | Webhook places order; callback sees completed state and shows confirmation |
| Signature invalid | 401; alert if repeated; event not processed |
| Stock lost / price changed before capture | Order not silently repriced; if capture succeeded and stock is unavailable → auto full refund via Razorpay + notify customer; if price changed → notify and refund or re-confirm, never charge a different amount |
| Payment captured after order cancelled/expired | Refund full amount automatically; flag for Finance review |
| Razorpay unavailable | Checkout shows error, keeps cart; COD remains available if eligible; alert via Sentry/Better Stack |
| Refund webhook out of order | Stored; `refund_detail.status` reconciled against latest provider state |

### 6.6 Reconciliation

- Daily (and on-demand) compare Razorpay payments/settlements against Medusa orders and `refund_detail`.
- Unmatched or mismatched payments go to a Finance review queue; refunds/chargebacks handled manually with audit trail.
- Razorpay fees and settlement reports are recorded for Finance reporting (not stored on orders).

## 7. Cash on Delivery (COD) lifecycle

### 7.1 COD state machine

```mermaid
stateDiagram-v2
    [*] --> pending_confirmation: COD order placed (stock reserved)
    pending_confirmation --> confirmed: Order Manager confirms
    pending_confirmation --> cancelled: customer cancels / unreachable / SLA auto-cancel
    confirmed --> shipped: Shiprocket shipment created
    shipped --> delivered: courier delivers, collects cash + fee + OTP
    shipped --> rto: delivery fails / refused
    rto --> rto_received: stock received + inspected
    rto_received --> closed: stock restocked (no refund due)
    delivered --> remittance_pending: awaiting Shiprocket remittance
    remittance_pending --> settled: remittance matched
    delivered --> return_requested: customer return request
    return_requested --> returned: approved + received
    returned --> refunded: COD refund paid via bank/UPI
    refunded --> [*]
    closed --> [*]
    settled --> [*]
```

### 7.2 Steps

1. Customer selects COD at checkout (only if eligible); fee and total shown before placement.
2. Order placed with `payment_method = cod`, `cod_status = pending_confirmation`; stock reserved; confirmation email states amount payable on delivery (total + COD fee).
3. Order Manager reviews the COD queue (`GET /admin/orders/queue?status=cod_pending_confirmation`), risk-checks and confirms (contacting the customer for high-value orders per policy — threshold `TBD`); or cancels.
4. On confirmation, the Shiprocket shipment is created (label, pickup) with the COD amount to collect; tracking webhook moves the order to `shipped` / `delivered`; customer receives shipped + tracking email.
5. At delivery the courier collects cash (order total + COD fee) and obtains the delivery OTP; tracking webhook marks `delivered` and the customer gets the delivered email.
6. Order enters `remittance_pending`; Shiprocket remits COD proceeds (cycle per Shiprocket terms). Finance/Order Manager syncs the remittance, matches orders, and marks `settled`.
7. Unconfirmed orders past the confirmation SLA are auto-cancelled and stock released (`confirmation_due_at`).

### 7.3 COD policy settings

| Setting | Where | Value |
|---|---|---|
| COD value cap | Admin setting | `TBD` (OD-005) |
| COD fee | Admin setting | `TBD` (OD-005) |
| Manual confirmation threshold / auto-confirm rule | Admin setting | `TBD` (OD-P01) |
| Confirmation SLA before auto-cancel | Admin setting | `TBD` (proposed 24–48 h) |
| COD fee refundability on returns | Policy | `TBD` (OD-P04) |

### 7.4 RTO (Return to Origin)

- Triggered when delivery fails/refuses (courier tracking webhook). Order moves `shipped → rto`; customer notified; Order Manager sees it in the RTO queue.
- On warehouse receipt and inspection, stock is restored (`rto_received → closed`); damaged-in-transit units are not restocked (quarantined).
- COD RTO: no cash was collected, so no refund is due; the order is closed.
- Prepaid RTO: refund is initiated after warehouse receipt/QC (full refund to original method) and a credit note issued if an invoice was issued.
- RTO reasons are recorded on `order_operations.rto_reason` for reporting.

### 7.5 COD remittance reconciliation

- Finance/Order Manager records or syncs Shiprocket remittance batches (`cod_remittance`) with remittance ID, amount, date, bank reference.
- Match batch to COD orders (`cod_remittance_order`); partial or excess amounts flagged; discrepancies investigated with Shiprocket before marking reconciled.
- Courier/COD fees deducted by Shiprocket are recorded for reporting; remittance status visible per order.

## 8. Cancellations, returns, and refunds

### 8.1 Cancellation

- Allowed before dispatch (cutoff policy `TBD` — OD-P02).
- Prepaid: full refund to the original Razorpay payment method; stock released; invoice cancelled if already issued and no goods shipped (or credit note if applicable — Finance/CA rule).
- COD: order cancelled, stock released, no refund (nothing paid). If the order was already shipped, cancellation becomes a return/RTO flow.
- All cancellation/refund actions are RBAC-checked and written to `audit_log`.

### 8.2 Return / refund flow

1. Customer requests a return from **Account → Orders** (`POST /store/orders/:id/return-request`) with reason, notes, optional photos (scope `TBD` — OD-A06).
2. Order Manager approves/rejects (`POST /admin/orders/:id/return-requests/:requestId/decision`).
3. If approved: pickup via Shiprocket → warehouse QC → Finance issues refund (`POST /admin/orders/:id/refunds`) and a credit note.
4. Customer receives status + refund emails. Return window, warranty terms, and deductions are `TBD` (OD-005 / OD-P07).

### 8.3 Refund matrix

| Scenario | Original method | Refund route | Stock | Documents |
|---|---|---|---|---|
| Cancel before dispatch | Prepaid (Razorpay) | Razorpay refund to source | Released | Invoice cancelled or credit note (Finance rule) |
| Cancel before dispatch | COD | No refund due | Released | None |
| Payment captured but order cancelled/stock lost | Prepaid | Automatic full Razorpay refund | Released | Credit note if invoice issued |
| Return approved after delivery | Prepaid | Razorpay refund (full/partial per policy) | Restocked after QC | Credit note linked to invoice |
| Return approved after delivery | COD | Bank/UPI transfer (RazorpayX or manual NEFT/UPI) | Restocked after QC | Credit note linked to invoice |
| RTO (delivery failed) | Prepaid | Razorpay refund after receipt/QC | Restocked if resalable | Credit note if invoice issued |
| RTO (delivery failed) | COD | No refund due | Restocked if resalable | None |
| Partial refund / goodwill | Prepaid | Partial Razorpay refund | — | Partial credit note |
| COD refund | COD | Bank/UPI transfer only — never cash | — | Credit note |

### 8.4 Refund execution

- **Prepaid:** `POST /admin/orders/:id/refunds` → Razorpay refund API (full/partial) → `refund_detail` stores `razorpay_refund_id`, amount, status; Razorpay webhook (`refund.processed` / `refund.failed`) updates status; customer notified on processed. Bank posting time is per Razorpay/bank (typically 5–7 working days — verify current).
- **COD:** Finance collects customer bank/UPI details through a secure, access-controlled flow (minimal fields, masked in UI, access audited; retention `TBD` — OD-P10) and pays via RazorpayX payout (if adopted — OD-T05) or manual NEFT/UPI; `refund_detail.payout_reference` stores the UTR/payout ID.
- **No cash refunds** for COD orders; refunds go to the customer's bank/UPI account.
- **Refund states:** `requested → processing → processed` or `failed` (retry/manual intervention; alert to Finance).
- **Idempotency:** `Idempotency-Key` on refund creation; a refund cannot exceed the paid/collected amount; duplicate requests return the existing refund.
- Refund email + credit note PDF link sent on success (FR-033).

## 9. GST invoicing and credit notes

### 9.1 Rules

- One GST invoice per placed order; HSN **8471**; GST rate and whether the margin scheme applies to refurbished goods are **`TBD — confirm with CA`** (OD-002). The invoice schema supports both tax-rate and margin-scheme calculations; the chosen method is configured and implemented before Phase 6 invoice work.
- Displayed prices are GST-inclusive (BR-002); taxable value and tax components are derived per CA-confirmed method.
- Tax split: place of supply = shipping state. Intra-state (seller state = buyer state) → CGST + SGST; inter-state → IGST. Seller state/GSTIN come from legal entity setup (`TBD` — OD-004).
- B2B: if the customer provides a valid GSTIN + legal name, the invoice shows buyer GSTIN; B2C otherwise.
- **Sequential, gap-free numbering** per financial year via `document_sequence` inside a locked transaction (e.g., `KLRN/26-27/0001`); numbers are never reused.
- Invoice snapshots (seller/buyer details, line items, tax) are immutable after issue; PDF is stored in R2 and downloaded via short-lived signed URL.
- Issued invoices are never edited; corrections use a credit note (and a new invoice if re-billed).

### 9.2 When an invoice is generated

| Order type | Invoice timing (proposed — confirm with CA) |
|---|---|
| Prepaid | On order placement after payment capture, before dispatch |
| COD | On order confirmation, before dispatch |
| Cancelled before invoice | No invoice; no sequence number consumed |
| Cancelled after invoice but before dispatch | Invoice marked cancelled with reason (number retained in sequence); credit note if tax already reported |
| Return/refund after delivery | Credit note linked to the invoice and refund |

### 9.3 Invoice fields (matches `DATABASE_SCHEMA.md` `invoice`)

Seller legal name/GSTIN/address; invoice number + date; buyer name/address/GSTIN (if any); place of supply; line items (description, HSN 8471, qty, unit price, taxable value, tax rate, CGST/SGST/IGST); taxable value, tax totals, grand total; order ID; PDF object key; status.

### 9.4 Credit notes

- Issued for refunds/cancellations after an invoice exists; own sequential series from `document_sequence` (`credit_note` table); linked to `invoice_id`, `order_id`, `refund_id`; reason; credited line items + tax reversal; PDF in R2.
- Emailed/linked to the customer with the refund notification.

### 9.5 Reports for CA

- Monthly export of invoices, credit notes, tax totals, and HSN summary (`TBD` format with CA; can start as CSV export in admin).

## 10. Security, compliance, and audit

- **PCI DSS:** hosted Razorpay checkout; Klarone never receives/stores card numbers, CVV, or UPI credentials (SAQ-A scope).
- **Secrets:** Razorpay key secret/webhook secret only in platform env vars; never logged; rotate on exposure.
- **Webhook security:** raw-body HMAC verification with timing-safe compare; idempotency table; rate-limit/alert on repeated invalid signatures.
- **RBAC:** refunds, cancellations, COD confirmations, remittance reconciliation, and invoice/credit-note actions require permitted roles (`AUTHORIZATION_SPEC.md`); every action writes `audit_log` (who, what, before/after).
- **Data minimisation (DPDP):** collect only what billing/shipping/refund needs; COD refund bank details are masked, access-controlled, and retention is `TBD` (OD-P10); no PII in AI logs.
- **Fraud controls:** COD cap, manual confirmation for high-value orders, optional per-phone/address order limits (`TBD`), RTO tracking; rate limits on checkout/serviceability endpoints.
- **Monitoring:** Sentry alerts on webhook failures/refund failures; Better Stack uptime on API/webhook endpoints; daily reconciliation reports.

## 11. Testing and go-live checklist

**Staging tests (Razorpay test keys + Shiprocket test/staging)**
- Prepaid happy path: UPI/card/netbanking test success → order placed once, confirmation + receipt emails, invoice PDF with sequential number.
- Failure/pending/retry paths; browser-closed path (webhook-only completion); duplicate and out-of-order webhooks; invalid signature; expired session/stock release.
- Payment captured after stock loss/price change → auto refund/notify.
- Refunds: full, partial, duplicate request, Razorpay refund webhook success/failure; COD bank/UPI refund with reference.
- COD: eligibility rules (serviceable/unserviceable/over cap), fee display, confirm/cancel, auto-cancel SLA, shipment creation, tracking webhooks, delivered → remittance → settle, RTO → restock → close.
- Invoice/credit note: concurrent orders produce unique gap-free numbers; cancelled invoice handling; credit note linked to refund; B2B GSTIN invoice; place-of-supply split.
- Emails: every trigger sent once; no duplicate emails on webhook retries.
- RBAC: each role's allowed/denied payment actions + audit log entries.

**Go-live checklist**
- [ ] Razorpay KYC approved; live keys set in production env only; test keys on staging.
- [ ] Webhook URL configured in Razorpay (live + test) with secret; verified end-to-end.
- [ ] Capture settings, enabled payment methods, settlement account confirmed.
- [ ] CA sign-off on GST rate/margin scheme, invoice timing, and credit-note handling; GSTIN/legal entity/address configured; invoice series set.
- [ ] COD cap, fee, confirmation SLA, auto-confirm rule, return window, warranty, RTO policy configured and published on policy pages.
- [ ] Shiprocket live credentials, pickup address, COD enabled, remittance process agreed.
- [ ] Small live transaction + refund verified; reconciliation report reviewed.
- [ ] Backup of pre-launch DB taken; monitoring/alerts active.

## 12. Open decisions

| ID | Decision | Notes / owner |
|---|---|---|
| OD-P01 | COD value cap, fee, manual confirmation threshold/auto-confirm rule, confirmation SLA | Business policy (`PRD.md` OD-005) |
| OD-P02 | Cancellation cutoff (before dispatch only? time window) | Business policy |
| OD-P03 | Razorpay payment provider on Medusa v2: community plugin vs custom module | Ties `TECH_STACK.md` OD-T04; blocks Phase 4 |
| OD-P04 | COD fee refundability on returns/cancellations; return shipping deduction | Business policy |
| OD-P05 | GST rate, margin scheme applicability, invoice timing, credit-note handling | CA confirmation (`PRD.md` OD-002) |
| OD-P06 | Payment session / stock reservation expiry duration | Phase 4 config (proposed 15–30 min) |
| OD-P07 | Return window, warranty terms, RTO rules, refund SLA | Business policy (`PRD.md` BR-008) |
| OD-P08 | Exact Razorpay webhook event names/payload fields; auto-capture configuration | Verify at integration (`API_SPEC.md` OD-A01) |
| OD-P09 | COD refunds via RazorpayX vs manual NEFT/UPI | Ties `TECH_STACK.md` OD-T05 |
| OD-P10 | Storage, masking, access control, and retention of customer bank/UPI details for COD refunds | Privacy/security review |
| OD-P11 | Seller legal entity, GSTIN, registered address, seller state | Legal setup (`PRD.md` OD-004) |
| OD-P12 | Monthly GST report/export format for CA | Confirm with CA |

## 13. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Payment spec drafted: methods, checkout, Razorpay lifecycle/webhooks, COD lifecycle/remittance/RTO, refunds matrix, GST invoices/credit notes, reconciliation, security, testing, open decisions |
