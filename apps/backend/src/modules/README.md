# Backend custom modules (Phase 1 scaffold)

Empty Medusa v2 modules registered in `medusa-config.ts`:

| Module | Tables (added later) | Owning phase |
|---|---|---|
| `refurb` | `refurb_grade`, `refurb_product_profile`, `refurb_variant_profile` | Phase 2 |
| `search` (module key `search_custom`) | `search_document`, `search_synonym`, `search_log` | Phase 3 |
| `ai` | `ai_session`, `ai_turn`, `ai_message`, `ai_feedback`, `ai_outcome_event`, `ai_prompt_version`, `ai_config`, `ai_usage_daily`, eval tables | Phase 5 |
| `access` | `staff_profile`, `role_permission`, `staff_invite`, `audit_log` | Phase 7 |
| `ops` | `invoice`, `credit_note`, `cod_remittance`, `cod_remittance_order`, `return_request`, `shipment_event`, `order_operations`, `order_tax_details`, `refund_detail` | Phases 4/7 |
| `platform` | `webhook_event`, `import_job`, `import_row_error`, `document_sequence` | Phases 2–4 |

Models, services, and migrations are added by the owning phase (`docs/DATABASE_SCHEMA.md`).
No models exist yet, so there is no module migration to generate in Phase 1 until a
Postgres database (Neon dev branch) is connected.
