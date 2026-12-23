import { model } from "@medusajs/framework/utils";

/**
 * One row per Medusa product: shared model-level refurb data and normalized
 * specs used for plain-language filtering (`DATABASE_SCHEMA.md` §5.1).
 */
export const RefurbProductProfile = model.define("refurb_product_profile", {
  product_id: model.text().primaryKey(),
  brand: model.text(),
  model: model.text(),
  specs_raw: model.json().nullable(),
  cpu_brand: model.text(),
  cpu_family: model.text(),
  cpu_model: model.text(),
  ram_gb: model.number(),
  ram_type: model.text(),
  storage_gb: model.number(),
  storage_type: model.text(),
  gpu_type: model.text(),
  gpu_model: model.text(),
  vram_gb: model.number().nullable(),
  screen_size_in: model.float(),
  resolution: model.text(),
  refresh_rate_hz: model.number().nullable(),
  weight_kg: model.float(),
  os: model.text(),
  ports: model.json().nullable(),
  use_case_tags: model.array(),
  search_summary: model.text(),
  accessories_included: model.array(),
  testing_checklist: model.json().nullable(),
  hsn_code: model.text().default("8471"),
  default_warranty_months: model.number().default(6),
  enrichment_status: model.text().default("pending"),
  enrichment_version: model.number().default(0),
  enrichment_error: model.text().nullable(),
  manual_overrides: model.json().nullable(),
});

export default RefurbProductProfile;
