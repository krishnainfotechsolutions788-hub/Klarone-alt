import { model } from "@medusajs/framework/utils";

/**
 * Seeded role → permission set (`AUTHORIZATION_SPEC.md` §5). The source of
 * truth for the matrix is `@klarone/shared`; migrations seed this table.
 */
export const RolePermission = model.define("role_permission", {
  role: model.text().primaryKey(),
  permission_key: model.text().primaryKey(),
});

export default RolePermission;
