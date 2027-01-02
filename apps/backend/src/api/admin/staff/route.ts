import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../lib/api";
import { listStaffProfiles } from "../../../lib/staff";

/** GET /admin/staff — list staff profiles, roles and active status. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const staff = await listStaffProfiles(req.scope);
    res.status(200).json({
      staff: staff.map((row) => ({
        user_id: row.user_id,
        email: row.email ?? null,
        role: row.role,
        display_name: row.display_name,
        is_active: row.is_active,
        invited_by: row.invited_by,
        created_at: row.created_at,
        updated_at: row.updated_at,
        deactivated_at: row.deactivated_at,
      })),
      count: staff.length,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
