import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getPg, rowsOf } from "../../../../../lib/pg";
import type { StaffInviteRow } from "../../../../../lib/staff";
import { publicInvite } from "../route";

function inviteIdOf(req: MedusaRequest): string {
  return String((req.params as Record<string, unknown>).id ?? "");
}

/**
 * DELETE /admin/staff/invites/:id — revoke a pending invite (idempotent).
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const pg = getPg(req.scope);
    const id = inviteIdOf(req);
    const existing = rowsOf<StaffInviteRow>(
      await pg.raw(`select * from "staff_invite" where id = ? limit 1`, [id])
    );
    const invite = existing[0];
    if (!invite) throw new CheckoutError("NOT_FOUND", "Invite not found.");
    if (invite.accepted_at) {
      throw new CheckoutError("CONFLICT", "This invite has already been accepted.", {
        reason: "invite_already_accepted",
      });
    }
    if (invite.revoked_at) {
      res.status(200).json({ invite: publicInvite(invite), already_revoked: true });
      return;
    }
    const updated = rowsOf<StaffInviteRow>(
      await pg.raw(
        `update "staff_invite" set revoked_at = now(), updated_at = now()
          where id = ? and revoked_at is null
          returning *`,
        [id]
      )
    );
    await writeAuditLog(req.scope, req, {
      actor,
      action: "staff.invite_revoked",
      resourceType: "staff_invite",
      resourceId: id,
      before: { revoked_at: null },
      after: { revoked_at: updated[0]?.revoked_at ?? new Date().toISOString() },
    });
    res.status(200).json({ invite: publicInvite(updated[0] ?? invite) });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
