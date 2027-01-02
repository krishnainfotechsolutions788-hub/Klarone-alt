import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { isStaffRole, staffRoleLabel } from "@klarone/shared";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { CheckoutError, handleRouteError } from "../../../../../../lib/api";
import { sendStaffInviteEmail } from "../../../../../../lib/notifications";
import { getPg, rowsOf } from "../../../../../../lib/pg";
import {
  STAFF_INVITE_TTL_HOURS,
  buildInviteUrl,
  generateInviteToken,
  type StaffInviteRow,
} from "../../../../../../lib/staff";

/**
 * POST /admin/staff/invites/:id/resend — rotates the single-use token,
 * extends expiry and re-sends the invite email. Not allowed once accepted or
 * revoked.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const pg = getPg(req.scope);
    const id = String((req.params as Record<string, unknown>).id ?? "");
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
      throw new CheckoutError("CONFLICT", "This invite has been revoked. Create a new invite.", {
        reason: "invite_revoked",
      });
    }
    if (!isStaffRole(invite.role)) {
      throw new CheckoutError("VALIDATION_ERROR", "This invite has an invalid role.");
    }
    const { token, tokenHash } = generateInviteToken();
    const expiresAt = new Date(Date.now() + STAFF_INVITE_TTL_HOURS * 3600 * 1000);
    const updated = rowsOf<StaffInviteRow>(
      await pg.raw(
        `update "staff_invite"
            set token_hash = ?, expires_at = ?, updated_at = now()
          where id = ? and accepted_at is null and revoked_at is null
          returning *`,
        [tokenHash, expiresAt, id]
      )
    );
    const row = updated[0];
    if (!row) throw new CheckoutError("CONFLICT", "This invite is no longer active.");
    const emailSent = await sendStaffInviteEmail(req.scope, {
      inviteId: row.id,
      email: row.email,
      roleLabel: staffRoleLabel(invite.role),
      inviteUrl: buildInviteUrl(token),
      expiresAt: row.expires_at,
      tokenHash: row.token_hash,
    });
    await writeAuditLog(req.scope, req, {
      actor,
      action: "staff.invite_resent",
      resourceType: "staff_invite",
      resourceId: id,
      before: { expires_at: invite.expires_at },
      after: { expires_at: row.expires_at },
    });
    res.status(200).json({
      invite: {
        id: row.id,
        email: row.email,
        role: row.role,
        expires_at: row.expires_at,
        accepted_at: row.accepted_at,
        revoked_at: row.revoked_at,
        created_at: row.created_at,
      },
      email_sent: emailSent,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
