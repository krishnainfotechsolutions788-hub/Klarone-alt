import { model } from "@medusajs/framework/utils";

/**
 * One row per variant (one refurbished unit/configuration). Links to
 * `refurb_grade.code` and to the Medusa variant by ID
 * (`DATABASE_SCHEMA.md` §5.1).
 */
export const RefurbVariantProfile = model.define("refurb_variant_profile", {
  variant_id: model.text().primaryKey(),
  condition_grade_code: model.text(),
  battery_health_pct: model.number(),
  cosmetic_notes: model.text().nullable(),
  warranty_months: model.number(),
  serial_or_asset_ref: model.text().nullable(),
  accessories_included: model.json().nullable(),
  is_active: model.boolean().default(true),
});

export default RefurbVariantProfile;
