import { model } from "@medusajs/framework/utils";

/**
 * Admin-managed condition grade definitions (`DATABASE_SCHEMA.md` §5.1, BR-001).
 * Provisional values come from `DEFAULT_GRADES`; final labels/thresholds are
 * pending owner decision OD-D08 and editable from the admin (Phase 7).
 */
export const RefurbGrade = model.define("refurb_grade", {
  code: model.text().primaryKey(),
  label: model.text(),
  description: model.text(),
  battery_health_min_pct: model.number().default(0),
  warranty_months_default: model.number().default(0),
  display_order: model.number().default(0),
  is_active: model.boolean().default(true),
});

export default RefurbGrade;
