import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getPg, rowsOf } from "../../../../../lib/pg";
import type { StaffProfileRow } from "../../../../../lib/staff";

/**
 * POST /admin/staff/:userId/deactivate — deactivates the staff profile.
 * Every subsequent (and in-flight) admin request is rejected by the RBAC
 * middleware immediately because it re-reads `staff_profile.is_active`.
 * Last active Super Admin cannot be deactivated.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const userId = String((req.params as Record<string, unknown>).userId ?? "");
    const pg = getPg(req.scope);
    const result = await pg.transaction(async (trx: any) => {
      await trx.raw(`select pg_advisory_xact_lock(hashtext('klarone:staff:super_admin'))`);
      const currentRows = rowsOf<StaffProfileRow>(
        await trx.raw(`select * from "staff_profile" where user_id = ? for update`, [userId])
      );
      const current = currentRows[0];
      if (!current) throw new CheckoutError("NOT_FOUND", "Staff member not found.");
      if (!current.is_active) {
        return { profile: current, changed: false };
      }
      if (current.role === "super_admin") {
        const countRows = rowsOf<{ count: number }>(
          await trx.raw(
            `select count(*)::int as count from "staff_profile"
              where role = 'super_admin' and is_active = true and user_id <> ?`,
            [userId]
          )
        );
        if (Number(countRows[0]?.count ?? 0) === 0) {
          throw new CheckoutError(
            "CONFLICT",
            "Cannot deactivate the only active Super Admin.",
            { reason: "last_super_admin" }
          );
        }
      }
      const updated = rowsOf<StaffProfileRow>(
        await trx.raw(
          `update "staff_profile"
              set is_active = false, deactivated_at = now(), updated_at = now()
            where user_id = ? returning *`,
          [userId]
        )
      );
      return { profile: updated[0] ?? current, changed: true };
    });

    if (result.changed) {
      await writeAuditLog(req.scope, req, {
        actor,
        action: "staff.deactivated",
        resourceType: "staff_user",
        resourceId: userId,
        before: { is_active: true, role: result.profile.role },
        after: { is_active: false, role: result.profile.role },
      });
    }
    res.status(200).json({
      user_id: userId,
      is_active: result.profile.is_active,
      changed: result.changed,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
