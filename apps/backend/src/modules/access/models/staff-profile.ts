import { model } from "@medusajs/framework/utils";

/**
 * Staff profile attached 1:1 to a Medusa admin user (`DATABASE_SCHEMA.md` §5.4).
 * One role per staff user at MVP (`AUTHORIZATION_SPEC.md` §2, OD-AU10).
 */
export const StaffProfile = model.define("staff_profile", {
  user_id: model.text().primaryKey(),
  role: model.text(),
  display_name: model.text().nullable(),
  is_active: model.boolean().default(true),
  invited_by: model.text().nullable(),
  deactivated_at: model.dateTime().nullable(),
});

export default StaffProfile;
