import { model } from "@medusajs/framework/utils";

/**
 * Persistent store settings (COD cap/fee/SLA, policies, tax) for Phase 7
 * admin settings. Env vars remain the defaults/fallbacks.
 */
export const PlatformSetting = model.define("platform_setting", {
  key: model.text().primaryKey(),
  value: model.json(),
  updated_by: model.text().nullable(),
});

export default PlatformSetting;
