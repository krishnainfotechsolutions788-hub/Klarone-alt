import { model } from "@medusajs/framework/utils";

/**
 * Staff invitation lifecycle (`AUTHORIZATION_SPEC.md` §8.1). Only a SHA-256
 * hash of the single-use token is stored.
 */
export const StaffInvite = model.define("staff_invite", {
  id: model.id({ prefix: "invt" }).primaryKey(),
  email: model.text(),
  role: model.text(),
  token_hash: model.text(),
  invited_by: model.text().nullable(),
  expires_at: model.dateTime(),
  accepted_at: model.dateTime().nullable(),
  revoked_at: model.dateTime().nullable(),
});

export default StaffInvite;
