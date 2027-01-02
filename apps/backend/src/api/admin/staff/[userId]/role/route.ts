import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { isStaffRole } from "@klarone/shared";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { getPg, rowsOf } from "../../../../../lib/pg";
import type { StaffProfileRow } from "../../../../../lib/staff";

/**
 * PATCH /admin/staff/:userId/role — `{ role }`. Single role per user; takes
 * effect on the next request (no permission cache). Last active Super Admin
 * cannot be demoted (enforced under an advisory lock).
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const userId = String((req.params as Record<string, unknown>).userId ?? "");
    const role = stringField(bodyOf(req), "role") ?? "";
    if (!isStaffRole(role)) {
      throw new CheckoutError("VALIDATION_ERROR", "role must be one of the 7 staff roles.", {
        field: "role",
      });
    }
    const pg = getPg(req.scope);
    const result = await pg.transaction(async (trx: any) => {
      await trx.raw(`select pg_advisory_xact_lock(hashtext('klarone:staff:super_admin'))`);
      const currentRows = rowsOf<StaffProfileRow>(
        await trx.raw(`select * from "staff_profile" where user_id = ? for update`, [userId])
      );
      const current = currentRows[0];
      if (!current) {
        throw new CheckoutError("NOT_FOUND", "Staff member not found.");
      }
      if (current.role === role) {
        return { profile: current, beforeRole: current.role, changed: false };
      }
      if (current.role === "super_admin" && current.is_active) {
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
            "Cannot demote the only active Super Admin. Promote another Super Admin first.",
            { reason: "last_super_admin" }
          );
        }
      }
      const updated = rowsOf<StaffProfileRow>(
        await trx.raw(
          `update "staff_profile" set role = ?, updated_at = now()
            where user_id = ? returning *`,
          [role, userId]
        )
      );
      return {
        profile: updated[0] ?? { ...current, role },
        beforeRole: current.role,
        changed: true,
      };
    });

    if (result.changed) {
      await writeAuditLog(req.scope, req, {
        actor,
        action: "staff.role_changed",
        resourceType: "staff_user",
        resourceId: userId,
        before: { role: result.beforeRole },
        after: { role: result.profile.role },
      });
    }
    res.status(200).json({
      user_id: userId,
      role: result.profile.role,
      changed: result.changed,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
