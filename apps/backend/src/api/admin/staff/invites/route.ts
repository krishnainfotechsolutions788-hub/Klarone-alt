import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { isStaffRole, staffRoleLabel } from "@klarone/shared";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError, stringField } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import { sendStaffInviteEmail } from "../../../../lib/notifications";
import { getPg, rowsOf } from "../../../../lib/pg";
import {
  buildInviteUrl,
  createStaffInvite,
  findStaffUserByEmail,
  isValidEmail,
  normalizeStaffEmail,
  type StaffInviteRow,
} from "../../../../lib/staff";

export function publicInvite(invite: StaffInviteRow) {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    expires_at: invite.expires_at,
    accepted_at: invite.accepted_at,
    revoked_at: invite.revoked_at,
    created_at: invite.created_at,
  };
}

/** GET /admin/staff/invites — list recent invites. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const pg = getPg(req.scope);
    const rows = rowsOf<StaffInviteRow>(
      await pg.raw(`select * from "staff_invite" order by created_at desc limit 200`)
    );
    res.status(200).json({ invites: rows.map(publicInvite), count: rows.length });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/**
 * POST /admin/staff/invites — `{ email, role }` creates an invite + email.
 * Supports `Idempotency-Key`; 409 if the email is already staff.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "staff_invite_create", async () => {
      const actor = adminActorOf(req)!;
      const body = bodyOf(req);
      const email = normalizeStaffEmail(stringField(body, "email"));
      const role = stringField(body, "role") ?? "";
      if (!email || !isValidEmail(email)) {
        throw new CheckoutError("VALIDATION_ERROR", "A valid email is required.", {
          field: "email",
        });
      }
      if (!isStaffRole(role)) {
        throw new CheckoutError(
          "VALIDATION_ERROR",
          "role must be one of the 7 staff roles.",
          { field: "role" }
        );
      }
      const existingStaff = await findStaffUserByEmail(req.scope, email);
      if (existingStaff) {
        throw new CheckoutError("CONFLICT", "This email already belongs to a staff member.", {
          reason: "email_already_staff",
        });
      }
      const pg = getPg(req.scope);
      const pending = rowsOf<StaffInviteRow>(
        await pg.raw(
          `select * from "staff_invite"
            where email = ? and accepted_at is null and revoked_at is null and expires_at > now()
            limit 1`,
          [email]
        )
      );
      if (pending[0]) {
        throw new CheckoutError(
          "CONFLICT",
          "An active invite already exists for this email. Resend or revoke it instead.",
          { reason: "invite_already_pending", invite_id: pending[0].id }
        );
      }

      const { invite, token } = await createStaffInvite(req.scope, {
        email,
        role,
        invitedBy: actor.userId,
      });
      const emailSent = await sendStaffInviteEmail(req.scope, {
        inviteId: invite.id,
        email,
        roleLabel: staffRoleLabel(role),
        inviteUrl: buildInviteUrl(token),
        expiresAt: invite.expires_at,
        tokenHash: invite.token_hash,
      });
      await writeAuditLog(req.scope, req, {
        actor,
        action: "staff.invite_created",
        resourceType: "staff_invite",
        resourceId: invite.id,
        after: { email, role, expires_at: invite.expires_at },
      });
      return {
        status: 201,
        body: { invite: publicInvite(invite), email_sent: emailSent },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
