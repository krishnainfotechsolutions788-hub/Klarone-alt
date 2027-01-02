import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  PERMISSION_KEYS,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  buildRolePermissionMatrix,
} from "@klarone/shared";

/** GET /admin/access/permissions — role → permission matrix for the admin UI. */
export async function GET(_req: MedusaRequest, res: MedusaResponse) {
  res.status(200).json({
    roles: STAFF_ROLES.map((role) => ({ role, label: STAFF_ROLE_LABELS[role] })),
    permissions: PERMISSION_KEYS,
    matrix: buildRolePermissionMatrix(),
    role_permissions: ROLE_PERMISSIONS,
  });
}

export const AUTHENTICATE = false;
