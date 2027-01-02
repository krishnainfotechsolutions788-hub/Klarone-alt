# DATABASE SCHEMA: Klarone

**Status:** Approved
**Version:** 0.4
**Last updated:** 2027-01-02

## 1. Document status

| Field | Value |
|---|---|
| Purpose | Persistent data model: entities, fields, relationships, indexes, ownership, lifecycle, retention |
| Source of truth | This document owns the data model. `API_SPEC.md` owns endpoint contracts; `TECH_SPEC.md` owns component boundaries |
| Related docs | `TECH_SPEC.md`, `API_SPEC.md`, `AI_SPEC.md`, `PAYMENT_SPEC.md`, `SEARCH_SPEC.md`, `AUTHORIZATION_SPEC.md`, `PRD.md` |
| Database | Neon PostgreSQL (closest region), extensions `pg_trgm`, `pgvector`, `tsvector` built-in |

## 2. Data principles

- **Medusa v2 is the commerce schema of record.** We do not fork or hand-edit Medusa core tables. Custom data lives in custom Medusa modules (own tables + migrations) linked to core records via module links or foreign keys where safe.
- **Storefront never connects to the database.** Only the Medusa API/worker holds DB credentials. The storefront reads/writes through Medusa APIs.
- **Exact core table names** are verified against the installed Medusa v2 version at Phase 1 scaffold (`TBD`). This doc references core concepts (product, variant, cart, order, etc.) and defines the custom tables we own.
- **Money convention:** Medusa core tables keep Medusa's native money format. Custom tables store INR amounts as **integer paise** (`*_paise`, 1 INR = 100 paise) to avoid floating-point errors. Currency is INR only.
- **Identifiers:** custom tables use `id text PRIMARY KEY` with a module prefix (Medusa style, e.g. `ais_`, `aix_`, `ref_`, `inv_`), except `*_id` references to Medusa core records which use Medusa's IDs. Timestamps are `timestamptz`.
- **No PII in AI tables.** AI tables store anonymised user identifiers and redacted message content only (FR-019, NFR-005).
- **Soft delete:** `deleted_at timestamptz` where records must be retained for audit/statutory reasons (products via Medusa, invoices/credit notes, AI eval cases). Hard delete only for privacy erasure and expired transient logs.

## 3. Medusa core tables relied on (not redefined here)

| Area | Core tables / concepts used | How Klarone extends |
|---|---|---|
| Catalog | product, product_variant, product_option, product_image, product_category, product_collection, product_tag, price / price_set / price_list | Refurb profiles (`refurb_product_profile`, `refurb_variant_profile`), grade reference table, specs/search document |
| Inventory | stock_location, inventory_item, inventory_level, reservation_item | Standard Medusa stock + reservations; no custom inventory table |
| Cart & checkout | cart, line_item, cart_address, shipping_method, payment_collection, payment_session, payment, capture | COD metadata + `order_operations`, `order_tax_details`, `webhook_event` |
| Orders & post-purchase | order, order_item, fulfillment, fulfillment_item, return, return_item, refund, refund_reason | `order_operations`, `cod_remittance*`, `invoice`, `credit_note`, `return_request`, `refund_detail`, `shipment_event` |
| Customers & auth | customer, customer_address, auth_identity, provider_identity, session, invite, user (admin) | `staff_profile`, `staff_invite`, `role_permission` |
| Promotions & tax | promotion, campaign, tax_region, tax_rate | GST invoice fields stored in `invoice`/`credit_note`; tax settings configured in Medusa + `document_sequence` |
| Notifications | notification | Resend provider + email templates in worker |
| Files | Medusa file module backed by R2 (S3 provider) | Image objects; invoice/credit note PDFs stored in R2 keys referenced from DB |

## 4. Entity-relationship overview (custom entities)

```mermaid
erDiagram
    PRODUCT ||--|| REFURB_PRODUCT_PROFILE : "has refurb profile"
    PRODUCT ||--o{ PRODUCT_VARIANT : "has"
    PRODUCT_VARIANT ||--|| REFURB_VARIANT_PROFILE : "has unit profile"
    REFURB_GRADE ||--o{ REFURB_VARIANT_PROFILE : "grades"
    PRODUCT ||--|| SEARCH_DOCUMENT : "indexed as"
    PRODUCT ||--o{ IMPORT_ROW_ERROR : "flagged by"
    IMPORT_JOB ||--o{ IMPORT_ROW_ERROR : "reports"

    CART ||--o| AI_OUTCOME_EVENT : "add_to_cart"
    ORDER ||--o{ ORDER_ITEM : "contains"
    ORDER ||--|| ORDER_TAX_DETAILS : "billing"
    ORDER ||--|| ORDER_OPERATIONS : "COD ops"
    ORDER ||--o| INVOICE : "invoiced by"
    INVOICE ||--o{ CREDIT_NOTE : "credited by"
    ORDER ||--o{ RETURN_REQUEST : "may have"
    ORDER ||--o{ REFUND_DETAIL : "refunded via"
    ORDER ||--o{ SHIPMENT_EVENT : "tracking"
    COD_REMITTANCE ||--o{ COD_REMITTANCE_ORDER : "settles"
    ORDER ||--o{ COD_REMITTANCE_ORDER : "settled by"

    USER ||--|| STAFF_PROFILE : "role profile"
    STAFF_PROFILE }o--|| ROLE_PERMISSION : "role grants"
    USER ||--o{ AUDIT_LOG : "actor"
    STAFF_INVITE ||--o| USER : "becomes"

    AI_SESSION ||--o{ AI_MESSAGE : "messages"
    AI_SESSION ||--o{ AI_TURN : "turns"
    AI_TURN ||--o{ AI_FEEDBACK : "feedback"
    AI_SESSION ||--o{ AI_OUTCOME_EVENT : "outcomes"
    AI_TURN ||--o| AI_EVAL_CASE : "exported as"
    AI_EVAL_CASE }o--o{ AI_EVAL_RUN : "evaluated in"
    AI_PROMPT_VERSION ||--o{ AI_TURN : "used by"
    AI_USAGE_DAILY ||--o{ AI_TURN : "aggregates"
    ORDER ||--o{ AI_OUTCOME_EVENT : "attributed purchase"
```

## 5. Custom tables

### 5.1 Refurb catalog module (`refurb`)

**`refurb_grade`** — admin-managed grade definitions (BR-001). Thresholds/values are `TBD` and editable in admin.

| Column | Type | Notes |
|---|---|---|
| `code` | text PK | e.g. `A`, `B`, `C` (final labels TBD) |
| `label` | text | Display name |
| `description` | text | Cosmetic criteria shown on PDP/grading guide |
| `battery_health_min_pct` | smallint | 0–100; minimum battery health for this grade |
| `warranty_months_default` | smallint | Default warranty for the grade |
| `display_order` | smallint | Sort order |
| `is_active` | boolean | Hide retired grades |
| `created_at`, `updated_at` | timestamptz | |

**`refurb_product_profile`** — one row per product (shared model-level refurb data + normalized specs used for filters/search).

| Column | Type | Notes |
|---|---|---|
| `product_id` | text PK | FK → Medusa product (1:1) |
| `brand` | text | Normalized brand (e.g. Dell, HP, Lenovo) |
| `model` | text | Normalized model name |
| `specs_raw` | jsonb | Source specs as imported/entered |
| `cpu_brand` | text | `intel` / `amd` / `apple` / other |
| `cpu_family` | text | e.g. i5, Ryzen 5, Core Ultra 5 |
| `cpu_model` | text | e.g. i5-1145G7 |
| `ram_gb` | smallint | |
| `ram_type` | text | DDR4 / DDR5 / LPDDR4X / … |
| `storage_gb` | integer | |
| `storage_type` | text | SSD / HDD / eMMC |
| `gpu_type` | text | `integrated` / `dedicated` |
| `gpu_model` | text | e.g. RTX 3050, Iris Xe |
| `vram_gb` | smallint | Nullable |
| `screen_size_in` | numeric(3,1) | e.g. 14.0, 15.6 |
| `resolution` | text | e.g. 1920x1080 |
| `refresh_rate_hz` | smallint | Nullable |
| `weight_kg` | numeric(4,2) | |
| `os` | text | e.g. Windows 11 Pro |
| `ports` | jsonb | Normalized port list |
| `use_case_tags` | text[] | e.g. `{gaming,student,business,creator}` |
| `search_summary` | text | Short human/LLM-readable summary (FR-006) |
| `accessories_included` | text[] | e.g. charger, box |
| `testing_checklist` | jsonb | Checklist items + pass/notes |
| `hsn_code` | text | Default `8471` |
| `default_warranty_months` | smallint | Product-level default; variant may override |
| `enrichment_status` | text | `pending` / `processing` / `ready` / `failed` / `needs_review` |
| `enrichment_version` | integer | Incremented on each re-index |
| `enrichment_error` | text | Nullable |
| `manual_overrides` | jsonb | Fields locked by Catalog Manager (preserved on re-enrich) |
| `created_at`, `updated_at` | timestamptz | |

**`refurb_variant_profile`** — one row per variant (one refurbished unit/configuration).

| Column | Type | Notes |
|---|---|---|
| `variant_id` | text PK | FK → Medusa product_variant (1:1) |
| `condition_grade_code` | text FK → `refurb_grade.code` | |
| `battery_health_pct` | smallint | CHECK 0–100 |
| `cosmetic_notes` | text | Honest notes (scratches, dents) shown on PDP |
| `warranty_months` | smallint | Overrides product default |
| `serial_or_asset_ref` | text | Internal asset reference (not shown publicly); nullable |
| `accessories_included` | jsonb | Optional override of product list |
| `is_active` | boolean | Listing active flag (separate from stock) |
| `created_at`, `updated_at` | timestamptz | |

### 5.2 Search module (`search` — Medusa module key `search_custom`)

> Medusa reserves the module key `search` for its built-in Search Module (`Modules.SEARCH`), so the custom Klarone module registers under `search_custom`. Tables below keep the `search_*` names.

**`search_document`** — one row per product, rebuilt by the enrichment pipeline.

| Column | Type | Notes |
|---|---|---|
| `product_id` | text PK | FK → Medusa product |
| `title` | text | Denormalized product title |
| `brand` | text | |
| `model` | text | |
| `category_handles` | text[] | For facet/filter |
| `search_summary` | text | |
| `use_case_tags` | text[] | |
| `specs` | jsonb | Normalized spec snapshot for filtering |
| `min_price_paise` | integer | Denormalized lowest active variant price (filter/sort) |
| `in_stock` | boolean | Denormalized availability |
| `max_battery_health_pct` | smallint | Best in-stock variant battery |
| `min_grade_rank` | smallint | Best (lowest) grade order available |
| `warranty_months` | smallint | Max warranty available |
| `tsv` | tsvector | Generated from title, brand, model, summary, tags (weighted A–D) |
| `embedding` | vector(N) | N = embedding dimension, set when provider is chosen (`TBD` — OD-D01) |
| `embedding_model` | text | Provider/model ID used |
| `index_version` | integer | Bumped on each re-index |
| `updated_at` | timestamptz | |

**`search_synonym`**

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `term` | text | Normalized term, unique |
| `synonyms` | text[] | Expansions (e.g. `gaming` → `dgpu`, `rtx`) |
| `is_active` | boolean | |
| `created_by` | text | Admin user ID |
| `created_at`, `updated_at` | timestamptz | |

**`search_log`** — anonymised query analytics for search insights (FR-046).

| Column | Type | Notes |
|---|---|---|
| `id` | bigint identity PK | |
| `query_redacted` | text | PII-pattern redacted |
| `normalized_query` | text | Lowercased/trimmed |
| `result_count` | integer | |
| `clicked_product_id` | text | Nullable |
| `session_hash` | text | Rotating hash, not a user ID |
| `created_at` | timestamptz | |

### 5.3 AI module (`ai`)

**`ai_session`**

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | e.g. `ais_...` |
| `anon_user_id` | text | Rotating hash/cookie ID; no PII |
| `entry_point` | text | `home` / `nav` / `search` / `pdp` / `direct` |
| `status` | text | `active` / `converted` / `abandoned` |
| `prompt_version` | text | Active prompt version at session start |
| `primary_model` | text | Model ID used |
| `fallback_used` | boolean | |
| `total_turns` | integer | |
| `total_tokens` | integer | |
| `estimated_cost_usd_micros` | bigint | Cost estimate in micro-USD |
| `last_activity_at` | timestamptz | |
| `created_at`, `updated_at` | timestamptz | |

**`ai_turn`** — one user→assistant exchange.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | e.g. `ait_...` |
| `session_id` | text FK → `ai_session.id` | |
| `turn_index` | integer | Unique per session |
| `user_message_redacted` | text | PII-redacted user input |
| `assistant_message_redacted` | text | Final assistant text (redacted) |
| `extracted_constraints` | jsonb | Structured requirements (budget, use case, RAM, GPU, …) |
| `filters_applied` | jsonb | SQL filter summary |
| `candidate_count` | integer | ≤ 20 |
| `candidates` | jsonb | Snapshot: product/variant IDs, scores, prices at turn time |
| `top_product_ids` | text[] | Top 3 shown (must be subset of candidates) |
| `prompt_version` | text FK → `ai_prompt_version.version` | |
| `model_id` | text | |
| `fallback_level` | smallint | 0 = primary, 1 = secondary LLM, 2 = deterministic |
| `latency_ms` | integer | End-to-end |
| `first_token_ms` | integer | Nullable |
| `tokens_in` / `tokens_out` | integer | |
| `estimated_cost_usd_micros` | bigint | |
| `error_code` | text | Nullable |
| `guardrail_flags` | jsonb | e.g. injection attempt, out-of-scope, hallucination rejected |
| `created_at` | timestamptz | |

**`ai_message`** — ordered conversation transcript (redacted) for session replay.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `session_id` | text FK | |
| `turn_id` | text FK → `ai_turn.id` | Nullable for greeting/system notices |
| `role` | text | `user` / `assistant` / `system_notice` |
| `content_redacted` | text | |
| `created_at` | timestamptz | |

**`ai_feedback`** — explicit feedback (FR-016).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `session_id` | text FK | |
| `turn_id` | text FK | Nullable |
| `product_id` | text | Nullable (feedback on a specific card) |
| `rating` | text | `up` / `down` |
| `reason_codes` | text[] | e.g. `wrong_budget`, `wrong_use_case`, `bad_condition`, `slow` |
| `comment_redacted` | text | Nullable |
| `created_at` | timestamptz | |

**`ai_outcome_event`** — implicit outcome attribution (FR-015, FR-060).

| Column | Type | Notes |
|---|---|---|
| `id` | bigint identity PK | |
| `session_id` | text FK | |
| `turn_id` | text | Nullable |
| `product_id` | text | Nullable |
| `event_type` | text | `card_impression` / `pdp_click` / `add_to_cart` / `purchase` |
| `cart_id` | text | Nullable |
| `order_id` | text | Nullable (set on purchase) |
| `metadata` | jsonb | e.g. quantity, position |
| `created_at` | timestamptz | |

**`ai_eval_case`** — exported session/turn for evaluation (FR-049).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `source_session_id` | text | Nullable for hand-written cases |
| `source_turn_id` | text | Nullable |
| `query` | text | Redacted user query/requirements |
| `requirements` | jsonb | Expected structured requirements |
| `expected_constraints` | jsonb | Hard constraints the answer must satisfy |
| `expected_product_ids` | text[] | Optional gold set |
| `tags` | text[] | e.g. `gaming`, `budget`, `no_match`, `injection` |
| `status` | text | `candidate` / `approved` / `rejected` |
| `dataset_version` | text | Set when exported to `evals/` |
| `created_by` | text | Admin user ID |
| `created_at`, `updated_at` | timestamptz | |

**`ai_eval_run`** — offline eval run summary (written by eval runner, not runtime).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `label` | text | Human label |
| `git_sha` | text | |
| `prompt_version` | text | |
| `model_id` | text | |
| `dataset_version` | text | |
| `metrics` | jsonb | constraint satisfaction, hallucinations, usefulness, p95 first token, fallback checks |
| `passed` | boolean | Launch gate thresholds (`AI_SPEC.md`) |
| `started_at`, `finished_at` | timestamptz | |
| `created_by` | text | |

**`ai_prompt_version`**

| Column | Type | Notes |
|---|---|---|
| `version` | text PK | e.g. `v1`, `v2-2026-12-22` |
| `label` | text | |
| `system_prompt` | text | |
| `config` | jsonb | Model params, guardrail settings |
| `is_active` | boolean | One active version at a time |
| `created_by` | text | |
| `created_at` | timestamptz | |

**`ai_config`** — runtime configuration (kill switch, provider/model selection, caps).

| Column | Type | Notes |
|---|---|---|
| `key` | text PK | e.g. `kill_switch`, `primary_model`, `fallback_model`, `daily_token_cap`, `daily_cost_cap_usd_micros`, `active_prompt_version` |
| `value` | jsonb | |
| `updated_by` | text | Admin user ID |
| `updated_at` | timestamptz | |

**`ai_usage_daily`** — daily aggregates for caps and reporting.

| Column | Type | Notes |
|---|---|---|
| `day` | date PK | IST day |
| `requests` | integer | |
| `tokens` | integer | |
| `estimated_cost_usd_micros` | bigint | |
| `fallback_count` | integer | |
| `error_count` | integer | |

### 5.4 Access / RBAC / audit module (`access`)

**`staff_profile`** — role attached to a Medusa admin user.

| Column | Type | Notes |
|---|---|---|
| `user_id` | text PK | FK → Medusa user |
| `role` | text | `super_admin` / `catalog_manager` / `order_manager` / `support_agent` / `finance` / `developer` / `analyst` |
| `display_name` | text | |
| `is_active` | boolean | Deactivation revokes access on next request |
| `invited_by` | text | Admin user ID |
| `created_at`, `updated_at`, `deactivated_at` | timestamptz | |

**`role_permission`** — seeded permission matrix (source: `AUTHORIZATION_SPEC.md`).

| Column | Type | Notes |
|---|---|---|
| `role` | text | |
| `permission_key` | text | e.g. `products.write`, `orders.refund`, `ai.kill_switch`, `staff.manage`, `audit.read` |
| PK | `(role, permission_key)` | |

**`staff_invite`** — invite lifecycle (may wrap Medusa invite).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `invt_<24 hex>` |
| `email` | text | Lowercased |
| `role` | text | Intended role |
| `token_hash` | text | Single-use SHA-256 token hash (plaintext token never stored) — indexed |
| `invited_by` | text | Super Admin user ID |
| `expires_at` | timestamptz | 72 h TTL from creation (OD-AU03 resolved; resend issues a new token + expiry) |
| `accepted_at` | timestamptz | Nullable; set once on acceptance |
| `revoked_at` | timestamptz | Nullable |
| `created_at`, `updated_at` | timestamptz | Indexed on `email`, `token_hash` |

**`audit_log`** — append-only record of privileged actions (FR-047).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `aud_<24 hex>` (implementation uses prefixed text ids, not a bigint identity) |
| `actor_user_id` | text | Nullable for system actions |
| `actor_role` | text | |
| `action` | text | e.g. `product.price_changed`, `order.refunded`, `staff.role_changed`, `ai.kill_switch_toggled` |
| `resource_type` | text | |
| `resource_id` | text | |
| `before_state` | jsonb | Nullable |
| `after_state` | jsonb | Nullable |
| `ip_hash` | text | Hashed, not raw IP |
| `request_id` | text | Correlates with logs |
| `created_at` | timestamptz | |

### 5.5 Orders, COD, invoicing module (`ops`)

**`order_tax_details`** — billing details captured at checkout for GST invoicing.

| Column | Type | Notes |
|---|---|---|
| `order_id` | text PK | FK → Medusa order |
| `buyer_gstin` | text | Nullable; validated 15-char format |
| `legal_business_name` | text | Nullable |
| `place_of_supply_state_code` | text | Derived from shipping address |
| `is_business_order` | boolean | |
| `invoice_email` | text | Nullable override |
| `created_at` | timestamptz | |

**`order_operations`** — COD and exception operations per order.

| Column | Type | Notes |
|---|---|---|
| `order_id` | text PK | FK → Medusa order |
| `payment_method` | text | `prepaid` / `cod` |
| `cod_status` | text | `not_applicable` / `pending_confirmation` / `confirmed` / `shipped` / `delivered` / `remittance_pending` / `settled` / `rto` / `cancelled` |
| `cod_fee_paise` | integer | |
| `cod_amount_due_paise` | integer | Order total + fee − paid amount |
| `confirmation_due_at` | timestamptz | Auto-cancel SLA |
| `confirmed_by` | text | Admin user ID |
| `confirmed_at` | timestamptz | |
| `rto_reason` | text | Nullable |
| `rto_initiated_at` | timestamptz | Nullable |
| `notes` | text | Internal notes |
| `updated_at` | timestamptz | |

**`cod_remittance`** — Shiprocket COD remittance batches.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `rem_<24 hex>` |
| `shiprocket_remittance_id` | text | Unique; mock sync batches use `MOCK-REM-YYYYMMDD` (IST delivery day), with `-2`, `-3`… suffixes when the base batch is already reconciled |
| `amount_paise` | integer | Recomputed from linked `cod_remittance_order` amounts on sync |
| `remitted_at` | timestamptz | |
| `reference` | text | UTR/bank reference |
| `status` | text | `received` / `partially_matched` / `reconciled` |
| `reconciled_by` | text | Admin user ID |
| `reconciled_at` | timestamptz | |
| `created_at` | timestamptz | |

**`cod_remittance_order`** — join table matching remittance to orders.

| Column | Type | Notes |
|---|---|---|
| `remittance_id` | text FK → `cod_remittance.id` | |
| `order_id` | text FK → Medusa order | |
| `amount_paise` | integer | |
| PK | `(remittance_id, order_id)` | No timestamps on this join table (composite PK only) |

**`document_sequence`** — gap-free sequential numbering per financial year (FR-044).

| Column | Type | Notes |
|---|---|---|
| `doc_type` | text | `invoice` / `credit_note` |
| `financial_year` | text | Full Indian FY, e.g. `2026-2027` (April–March, IST) |
| `prefix` | text | Number prefix without year, e.g. `KLRN` (number format `KLRN/26-27/0001`; 4-digit zero-padded) |
| `next_number` | integer | Incremented inside a locked transaction (`document_sequence` row lock + advisory lock `klarone:invoice-order:<orderId>` inside a pg transaction; gap-free) |
| `updated_at` | timestamptz | |
| PK | `(doc_type, financial_year)` | |

**`invoice`**

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `inv_<24 hex>` |
| `invoice_number` | text UNIQUE | From `document_sequence` (e.g. `KLRN/26-27/0001`) |
| `order_id` | text UNIQUE FK → Medusa order | One invoice per order at MVP |
| `invoice_date` | timestamptz (model `dateTime`) | Issue date in IST |
| `place_of_supply_state_code` | text | From shipping address state |
| `seller_legal_name`, `seller_gstin`, `seller_address` | text | Snapshot at issue. Provisional local defaults until OD-004 (`Klarone (Provisional Seller - OD-004)`, GSTIN `27AAAPL1234A1ZI`, Maharashtra 27); env overrides `KLARONE_SELLER_LEGAL_NAME/GSTIN/ADDRESS/STATE_CODE`; production throws `SELLER_CONFIG_MISSING` when absent |
| `buyer_name`, `buyer_address`, `buyer_gstin` | text | Snapshot at issue (`buyer_gstin` nullable) |
| `line_items` | jsonb | Description, HSN, qty, unit price, taxable value, tax rate, CGST/SGST/IGST split; includes shipping (HSN 996812) and COD fee lines when applicable; GST-inclusive allocation after discounts |
| `taxable_value_paise` | integer | |
| `cgst_paise`, `sgst_paise`, `igst_paise` | integer | Intra-state (seller state = place of supply) → CGST+SGST; else IGST. Provisional 18% GST-inclusive rate (`KLARONE_GST_TAX_RATE_PCT`, `KLARONE_GST_SCHEME`); `margin` scheme throws `GST_MARGIN_SCHEME_NOT_CONFIGURED` (OD-002) |
| `total_paise` | integer | GST-inclusive order total |
| `tax_rate_pct` | numeric | `TBD` with CA (OD-002); provisional 18 |
| `pdf_object_key` | text | R2 key `invoices/<FY>/<safe invoice number>.pdf` (e.g. `invoices/2026-2027/KLRN-26-27-0001.pdf`) |
| `status` | text | `issued` / `cancelled` |
| `issued_at` | timestamptz | |
| `created_at` | timestamptz | |

**`credit_note`**

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `credit_note_number` | text UNIQUE | From `document_sequence` (`doc_type = 'credit_note'`, prefix `KLRN/CN`, e.g. `KLRN/CN/26-27/0001`) |
| `invoice_id` | text FK → `invoice.id` | Indexed; required — an issued invoice must exist |
| `order_id` | text FK | Indexed; one credit note per refund/order creation call (idempotent via advisory lock `klarone:credit-note:<orderId>`) |
| `refund_id` | text | Custom refund (`refund_detail.id`) the credit note is linked to (explicit `refund_id` or the order's latest refund) |
| `reason` | text | |
| `line_items` | jsonb | Credited lines (GST allocation mirrors the invoice) |
| `taxable_value_paise`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_paise` | integer | |
| `tax_rate_pct` | numeric(5,2) | Snapshot of invoice tax rate |
| `pdf_object_key` | text | R2 key `credit-notes/<FY>/<safe credit note number>.pdf` |
| `status` | text | Default `issued` |
| `issued_at` | timestamptz | |
| `created_at` | timestamptz | |

**`return_request`**

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `req_<24 hex>` |
| `order_id` | text FK | |
| `customer_id` | text | Nullable for guest orders handled by support; set to the order's customer when known |
| `request_type` | text | `cancel` (before dispatch; guest lookup token or customer auth) / `return` (customer auth; after confirmed/delivered) — Phase 6 addition |
| `reason_code` | text | Cancel: free-form reason string (≤120 chars; UI list `CANCEL_REQUEST_REASONS`). Return: enum `damaged_on_arrival`, `wrong_item`, `not_as_described`, `defective`, `missing_accessory`, `other` (`RETURN_REQUEST_REASON_VALUES`) |
| `notes` | text | Customer description (optional) |
| `photo_object_keys` | jsonb | Optional uploaded evidence in R2 (`returns/<orderId>/...`, max 5 keys, presigned PUT via `/store/uploads/return-photo`) |
| `status` | text | `requested` / `approved` / `rejected` / `received` / `refunded` / `closed` |
| `decided_by` | text | Admin user ID |
| `decided_at` | timestamptz | |
| `medusa_return_id` | text | Link to Medusa return when created |
| `created_at`, `updated_at` | timestamptz | |
| Unique index | partial | `UQ_return_request_open` on `(order_id, request_type)` where status in (`requested`, `approved`, `received`) — one open request per type per order |

**`refund_detail`** — refund execution details (extends Medusa refund).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `rfnd_<24 hex>` |
| `order_id` | text FK | |
| `medusa_refund_id` | text | Link to Medusa refund record |
| `amount_paise` | integer | |
| `method` | text | `razorpay` / `cod_bank_transfer` |
| `razorpay_refund_id` | text | Nullable |
| `payout_reference` | text | Nullable (RazorpayX/manual UTR) |
| `status` | text | `requested` (default) / `processing` / `processed` / `failed` |
| `reason` | text | Default `''` |
| `requested_by` | text | Customer/admin |
| `processed_by` | text | Admin user ID |
| `processed_at` | timestamptz | |
| `failure_reason` | text | Nullable; populated when processing fails |
| `idempotency_key` | text | Nullable; partial unique index `UQ_refund_detail_idempotency` on `(idempotency_key) where idempotency_key is not null` — duplicate refund creation rejection |
| `created_at`, `updated_at` | timestamptz | |

**`shipment_event`** — Shiprocket tracking/status history for audit and customer timeline.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `shpe_<24 hex>` (implementation uses prefixed text ids; process-created/heuristic ids are deterministic hashes for idempotency) |
| `order_id` | text FK | Indexed with `event_at DESC` |
| `fulfillment_id` | text | Nullable (Medusa fulfillment) |
| `shiprocket_shipment_id` | text | Nullable (mock shipments use `mock_ship_<hash10>`) |
| `awb` | text | Nullable |
| `courier` | text | Nullable |
| `status` | text | Shiprocket status code/name |
| `event_at` | timestamptz | |
| `payload` | jsonb | Raw event (redacted of PII not needed for display) |
| `created_at` | timestamptz | |

### 5.6 Platform / integration module (`platform`)

**`webhook_event`** — idempotency + audit for inbound webhooks (FR-026).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `provider` | text | `razorpay` / `shiprocket` |
| `event_id` | text | Provider event ID (or derived hash) |
| `event_type` | text | |
| `payload` | jsonb | Raw payload snapshot |
| `signature_valid` | boolean | |
| `status` | text | `received` / `processed` / `failed` / `ignored` |
| `error` | text | Nullable |
| `processed_at` | timestamptz | Nullable |
| `created_at` | timestamptz | |
| UNIQUE | `(provider, event_id)` | Duplicate deliveries ignored |

**`import_job`** — CSV import runs (FR-042).

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | |
| `file_object_key` | text | R2 key of uploaded CSV |
| `status` | text | `uploaded` / `validating` / `validated` / `applying` / `completed` / `failed` |
| `total_rows`, `valid_rows`, `error_rows` | integer | |
| `report` | jsonb | Summary + warnings; inline imports store `csv_text` (≤512 KB) so apply can re-read rows |
| `created_by` | text | Admin user ID |
| `created_at`, `finished_at` | timestamptz | |

**`import_row_error`**

| Column | Type | Notes |
|---|---|---|
| `id` | bigint identity PK | |
| `import_job_id` | text FK | |
| `row_number` | integer | |
| `sku` | text | Nullable |
| `field` | text | Nullable |
| `message` | text | |
| `raw_row` | jsonb | |

**`platform_setting`** — persisted runtime settings overriding env defaults (Phase 7). Written by admin settings endpoints and hydrated at backend startup by `SettingsLoader`; values are cached in-process for sync config accessors (`getCheckoutConfig`, `getInvoiceTaxConfig`).

| Column | Type | Notes |
|---|---|---|
| `key` | text PK | `cod` / `policies` / `tax` |
| `value` | jsonb | `cod`: `{ cod_fee_paise, cod_cap_paise, cod_confirmation_sla_hours }`; `policies`: `{ returns_window_days, warranty_summary, return_policy, privacy_policy, terms_of_service, shipping_policy, support_email }`; `tax`: `{ tax_rate_pct, scheme, hsn, shipping_hsn, invoice_prefix, seller_legal_name, seller_gstin, seller_address, seller_state_code }` |
| `updated_by` | text | Admin user ID (nullable) |
| `created_at`, `updated_at` | timestamptz | |

**`request_idempotency`** — idempotency records for custom admin mutations (`Idempotency-Key` / `X-Idempotency-Key`, 8–120 chars). Unique `(scope, key)`; rows with `response_status` set are replayed verbatim (original status/body + `Idempotent-Replayed: true`); a differing request hash returns `409 CONFLICT`; in-flight rows (`response_status` null) return `409 CONFLICT`; failed handlers delete their row.

| Column | Type | Notes |
|---|---|---|
| `id` | text PK | `idem_<24 hex>` |
| `scope` | text | e.g. `order_cancel`, `refund_process`, `order_shipment_create`, `order_invoice_generate`, `search_reindex` |
| `key` | text | Client-supplied idempotency key |
| `request_hash` | text | SHA-256 of stable-serialized request payload |
| `response_status` | integer | Nullable while in flight |
| `response_body` | jsonb | Nullable while in flight |
| `created_at`, `updated_at` | timestamptz | |
| UNIQUE INDEX | `UQ_request_idempotency_scope_key` on `(scope, key)` | Replay/lock lookup |

## 6. Relationships summary

- Product 1:1 `refurb_product_profile`; product 1:many variants; variant 1:1 `refurb_variant_profile`; variant N:1 `refurb_grade`.
- Product 1:1 `search_document` (rebuilt on change; deleted with product).
- Order 1:1 `order_tax_details`; 1:1 `order_operations`; 1:0..1 `invoice`; 1:many `credit_note`, `return_request`, `refund_detail`, `shipment_event`.
- `cod_remittance` N:many orders via `cod_remittance_order`.
- Admin user 1:1 `staff_profile`; `role_permission` seeded per role; `audit_log` references actor user; `staff_invite` is public-accepted (token hash lookup) and becomes an admin `user` + `staff_profile` when accepted.
- `platform_setting` and `request_idempotency` are standalone platform tables (no FK to Medusa entities).
- `ai_session` 1:many `ai_turn`, `ai_message`, `ai_feedback`, `ai_outcome_event`; `ai_turn` 0..1 `ai_eval_case`; eval cases many-to-many eval runs via export snapshot (`dataset_version`).
- `ai_outcome_event.order_id` links AI consultation to Medusa order for attribution.

## 7. Indexes

| Table | Index | Purpose |
|---|---|---|
| `search_document` | GIN (`tsv`) | Full-text search |
| `search_document` | GIN (`title` gin_trgm_ops), GIN (`brand` gin_trgm_ops), GIN (`model` gin_trgm_ops) | Typo-tolerant matching |
| `search_document` | HNSW (`embedding` vector_cosine_ops) | Semantic similarity |
| `search_document` | GIN (`use_case_tags`), GIN (`specs` jsonb_path_ops) | Facet/filter |
| `search_document` | btree (`in_stock`, `min_price_paise`), btree (`max_battery_health_pct`), btree (`min_grade_rank`), btree (`warranty_months`) | Structured filters/sort |
| `search_synonym` | unique (`term`) | Lookup |
| `search_log` | btree (`created_at` DESC), btree (`normalized_query`) | Insights aggregation |
| `refurb_variant_profile` | btree (`condition_grade_code`), btree (`battery_health_pct`), btree (`warranty_months`) | Admin quality/filtering |
| `ai_session` | btree (`created_at` DESC), btree (`status`), btree (`fallback_used`) | Session explorer filters |
| `ai_turn` | unique (`session_id`, `turn_index`), btree (`created_at` DESC), btree (`model_id`), btree (`fallback_level`) | Replay/filter |
| `ai_message` | btree (`session_id`, `created_at`) | Transcript load |
| `ai_feedback` | btree (`session_id`), btree (`rating`) | Quality review |
| `ai_outcome_event` | btree (`session_id`), btree (`order_id`), btree (`event_type`, `created_at`) | Attribution |
| `ai_eval_case` | btree (`status`), GIN (`tags`) | Eval curation |
| `order_operations` | btree (`cod_status`, `confirmation_due_at`), btree (`payment_method`) | COD queue + auto-cancel job |
| `invoice` | unique (`invoice_number`), unique (`order_id`) | Numbering integrity |
| `credit_note` | unique (`credit_note_number`), btree (`order_id`) | |
| `return_request` | btree (`status`), btree (`order_id`) | Ops queue |
| `refund_detail` | btree (`status`), btree (`order_id`), partial unique `UQ_refund_detail_idempotency` (`idempotency_key`) where not null | Ops queue + duplicate refund guard |
| `shipment_event` | btree (`order_id`, `event_at` DESC), PK (`id`) | Tracking timeline + idempotent event insert |
| `staff_invite` | btree (`email`), btree (`token_hash`) | Invite lookup / duplicate guards |
| `staff_profile` | btree (`role`) | Role listing |
| `audit_log` | btree (`created_at` DESC), btree (`actor_user_id`), btree (`resource_type`, `resource_id`), btree (`action`) | Audit viewer filters |
| `document_sequence` | PK (`doc_type`, `financial_year`) | Invoice + credit note numbering |
| `request_idempotency` | unique `UQ_request_idempotency_scope_key` (`scope`, `key`) | Admin mutation replay/lock |
| `cod_remittance_order` | PK (`remittance_id`, `order_id`) | Remittance↔order linkage |
| `webhook_event` | unique (`provider`, `event_id`), btree (`status`) | Idempotency |
| `cod_remittance` | unique (`shiprocket_remittance_id`) | Reconciliation |

## 8. Ownership and access

| Actor | Access path | Notes |
|---|---|---|
| Storefront | Medusa Store API only | No DB credentials; scoped publishable key |
| Medusa API/worker | DB role `app` (pooled connection) | Read/write via Medusa modules/workflows |
| Migrations | DB role `migrator` (direct connection) | Used only by CI/CD migration job |
| Analysts / staff | Admin API with RBAC | No direct DB access; exports via admin |
| Developer | Admin API + `evals/` scripts | Read-only DB access for diagnostics only if needed (`TBD`) |

- Table ownership at DB level: `app` owns custom module tables via migrations; `migrator` runs DDL.
- Row-level authorization is enforced in the application (Medusa RBAC + customer scoping), not via DB RLS at MVP.

## 9. Lifecycle, retention, and backups

| Data | Lifecycle | Proposed retention |
|---|---|---|
| Products / variants | Soft-deleted via Medusa; search doc removed; order line items retain snapshot | Per Medusa/order needs |
| Carts | Expire via Medusa + stale-cart cleanup job | Transient |
| Orders, payments, invoices, credit notes | Never hard-deleted; status transitions only | **TBD — statutory retention confirm with CA** (do not purge until confirmed) |
| Returns, refunds, COD remittance | Retained with order | With order |
| AI sessions, turns, messages, feedback | Redacted at write; anonymous | 90 days proposed (OD-X05) |
| AI eval cases / runs | Redacted; retained for regression history | Indefinite proposed |
| Search logs | Anonymised | 90 days proposed |
| Audit log | Append-only; no update/delete through app | 1 year proposed (OD-D05) |
| Webhook events | Payload snapshot | 90 days proposed |
| Import jobs | Report retained | 1 year proposed |
| Backups | Neon PITR + nightly `pg_dump` to R2 | 30 days |

- **Privacy erasure:** deleting a customer account anonymises order contact display where legally allowed; order/invoice records retained as required by law; AI data is already anonymous.
- **Backups:** nightly logical dump to R2 (encrypted, restricted IAM), restore tested before launch (`TEST_PLAN.md`).

## 10. Migrations and seeding

- Medusa core migrations + custom module migrations run via Medusa CLI against the **direct (non-pooled)** Neon connection.
- Flow: local → Neon staging branch → Neon production branch on promotion (TECH_SPEC §6.2).
- Migrations are additive/expand-contract; destructive changes require backup + explicit approval.
- Seed scripts: roles/permissions (seeded by `Migration20261231120000` from shared `ROLE_PERMISSIONS`), grade definitions (values TBD), AI prompt v1 + config defaults, sample catalog for local/staging only, and bootstrap Super Admin (`apps/backend/scripts/seed-admin.ts` / `pnpm --filter @klarone/backend seed:admin`, env `ADMIN_EMAIL`/`ADMIN_PASSWORD`).

## 11. Open decisions

| ID | Decision | Notes |
|---|---|---|
| OD-D01 | Embedding model and vector dimension `N` | Depends on `TECH_STACK.md` OD-T02; migration sets `vector(N)` |
| OD-D02 | Statutory retention for orders, invoices, payments, credit notes | Confirm with CA/legal |
| OD-D03 | Unit model: variant per refurbished unit vs variant per configuration + unit serial inventory item | Proposed: variant = sellable unit/configuration; confirm with catalog ops in Phase 2 |
| OD-D04 | Invoice/credit note PDF object layout and renderer | Relates to `TECH_SPEC.md` OD-X04 |
| OD-D05 | Audit log retention and tamper-evidence approach | Proposed 1 year, append-only; DB trigger vs role restriction |
| OD-D06 | Store buyer GSTIN on `order_tax_details` vs address metadata | Proposed `order_tax_details` |
| OD-D07 | Privacy deletion semantics for AI session data linked to orders | Anonymous sessions; confirm erasure handling with privacy review |
| OD-D08 | Exact grade labels/thresholds (`refurb_grade` seed values) | Business decision (`PRD.md` BR-001) |

## 12. Change history

| Date | Version | Change |
|---|---|---|
| 2026-12-22 | 0.1 | Data model drafted: custom modules for refurb, search, AI, access/audit, orders/COD/invoicing, platform; indexes, lifecycle, retention, open decisions |
| 2026-12-22 | 0.2 | Clarified custom search module registers under Medusa key `search_custom` (`search` is reserved by Medusa's built-in Search Module) |
| 2027-01-02 | 0.4 | Phase 7 schema: added `platform_setting` + `request_idempotency`; aligned `staff_invite` (`invt_*`, 72 h), `audit_log` (`aud_*`), `shipment_event` (`shpe_*`), `refund_detail` (`failure_reason`, partial unique `idempotency_key`), `credit_note` (`tax_rate_pct`, `status`, `KLRN/CN` numbering, R2 key), `cod_remittance_order` (no timestamps), mock `MOCK-REM-YYYYMMDD` batches, import report `csv_text`, indexes, seeding notes |
