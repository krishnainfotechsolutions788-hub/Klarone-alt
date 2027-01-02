import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getPg, rowsOf } from "../../../../../lib/pg";
import type { StaffProfileRow } from "../../../../../lib/staff";

/** POST /admin/staff/:userId/reactivate — re-enables an inactive staff user. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const userId = String((req.params as Record<string, unknown>).userId ?? "");
    const pg = getPg(req.scope);
    const currentRows = rowsOf<StaffProfileRow>(
      await pg.raw(`select * from "staff_profile" where user_id = ? limit 1`, [userId])
    );
    const current = currentRows[0];
    if (!current) throw new CheckoutError("NOT_FOUND", "Staff member not found.");
    if (current.is_active) {
      res.status(200).json({ user_id: userId, is_active: true, changed: false });
      return;
    }
    const updated = rowsOf<StaffProfileRow>(
      await pg.raw(
        `update "staff_profile"
            set is_active = true, deactivated_at = null, updated_at = now()
          where user_id = ? returning *`,
        [userId]
      )
    );
    await writeAuditLog(req.scope, req, {
      actor,
      action: "staff.reactivated",
      resourceType: "staff_user",
      resourceId: userId,
      before: { is_active: false, role: current.role },
      after: { is_active: true, role: current.role },
    });
    res.status(200).json({
      user_id: userId,
      is_active: updated[0]?.is_active ?? true,
      changed: true,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
