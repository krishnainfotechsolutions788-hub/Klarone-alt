import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { isStaffRole, type StaffRole } from "@klarone/shared";
import { CheckoutError } from "./api";
import { getPg, rowsOf } from "./pg";
import { getRequestId } from "./api";

/** Invite expiry (OD-AU03 proposed 72h). */
export const STAFF_INVITE_TTL_HOURS = 72;
export const STAFF_EMAIL_VERIFY_TTL_HOURS = 24;

export interface StaffProfileRow {
  user_id: string;
  role: string;
  display_name: string | null;
  is_active: boolean;
  invited_by: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  deactivated_at: string | Date | null;
  email?: string | null;
}

export interface StaffInviteRow {
  id: string;
  email: string;
  role: string;
  token_hash: string;
  invited_by: string | null;
  expires_at: string | Date;
  accepted_at: string | Date | null;
  revoked_at: string | Date | null;
  created_at: string | Date;
}

export function normalizeStaffEmail(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

/** Password policy (OD-AU05 proposed): minimum 12 characters. */
export function validateStaffPassword(password: unknown, email?: string): string | null {
  if (typeof password !== "string") return "Password is required.";
  if (password.length < 12) return "Password must be at least 12 characters.";
  if (password.length > 200) return "Password must be 200 characters or fewer.";
  if (email && password.toLowerCase() === email.toLowerCase()) {
    return "Password must not equal your email address.";
  }
  return null;
}

export function generateInviteToken(): { token: string; tokenHash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function staffInviteBaseUrl(): string {
  return (
    process.env.KLARONE_BACKEND_URL?.trim().replace(/\/+$/, "") ||
    process.env.KLARONE_ADMIN_URL?.trim().replace(/\/+$/, "") ||
    "http://localhost:9000"
  );
}

export function buildInviteUrl(token: string): string {
  return `${staffInviteBaseUrl()}/admin/staff/invites/accept?token=${encodeURIComponent(token)}`;
}

export async function listStaffProfiles(container: MedusaContainer): Promise<StaffProfileRow[]> {
  const pg = getPg(container);
  const rows = rowsOf<StaffProfileRow>(
    await pg.raw(
      `select sp.user_id, sp.role, sp.display_name, sp.is_active, sp.invited_by,
              sp.created_at, sp.updated_at, sp.deactivated_at,
              u.email as email
         from "staff_profile" sp
         left join "user" u on u.id = sp.user_id
        order by sp.created_at asc`
    )
  );
  return rows;
}

export async function getStaffProfile(
  container: MedusaContainer,
  userId: string
): Promise<StaffProfileRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<StaffProfileRow>(
    await pg.raw(
      `select sp.*, u.email as email
         from "staff_profile" sp
         left join "user" u on u.id = sp.user_id
        where sp.user_id = ? limit 1`,
      [userId]
    )
  );
  return rows[0] ?? null;
}

export async function countActiveSuperAdmins(
  container: MedusaContainer,
  excludeUserId?: string
): Promise<number> {
  const pg = getPg(container);
  const rows = rowsOf<{ count: number }>(
    await pg.raw(
      excludeUserId
        ? `select count(*)::int as count from "staff_profile"
            where role = 'super_admin' and is_active = true and user_id <> ?`
        : `select count(*)::int as count from "staff_profile"
            where role = 'super_admin' and is_active = true`,
      excludeUserId ? [excludeUserId] : []
    )
  );
  return Number(rows[0]?.count ?? 0);
}

export async function findStaffUserByEmail(
  container: MedusaContainer,
  email: string
): Promise<{ user_id: string; role: string | null } | null> {
  const pg = getPg(container);
  const normalized = normalizeStaffEmail(email);
  const userRows = rowsOf<{ id: string }>(
    await pg.raw(`select id from "user" where lower(email) = ? and deleted_at is null limit 1`, [
      normalized,
    ])
  );
  const user = userRows[0];
  if (!user) return null;
  const profileRows = rowsOf<{ role: string }>(
    await pg.raw(`select role from "staff_profile" where user_id = ? limit 1`, [user.id])
  );
  return { user_id: user.id, role: profileRows[0]?.role ?? null };
}

export function inviteIsOpen(invite: StaffInviteRow, now = Date.now()): boolean {
  if (invite.accepted_at || invite.revoked_at) return false;
  const expires = new Date(invite.expires_at).getTime();
  return Number.isFinite(expires) && expires > now;
}

/** Stores a new invite row. Caller validates role/email and handles idempotency. */
export async function createStaffInvite(
  container: MedusaContainer,
  input: { email: string; role: StaffRole; invitedBy: string | null }
): Promise<{ invite: StaffInviteRow; token: string }> {
  const pg = getPg(container);
  const id = `invt_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const { token, tokenHash } = generateInviteToken();
  const expiresAt = new Date(Date.now() + STAFF_INVITE_TTL_HOURS * 3600 * 1000);
  const rows = rowsOf<StaffInviteRow>(
    await pg.raw(
      `insert into "staff_invite"
         (id, email, role, token_hash, invited_by, expires_at, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, now(), now())
       returning *`,
      [id, input.email, input.role, tokenHash, input.invitedBy, expiresAt]
    )
  );
  return { invite: rows[0], token };
}

/**
 * Accepts a pending invite: creates the Medusa user, registers emailpass
 * credentials, links the auth identity and creates the active staff profile.
 * Returns 400/409/410-equivalent `CheckoutError`s for invalid tokens.
 */
export async function acceptStaffInvite(
  container: MedusaContainer,
  input: { token: string; password: string; displayName?: string }
): Promise<{ user_id: string; email: string; role: StaffRole; display_name: string | null; invite_id: string }> {
  const pg = getPg(container);
  const tokenHash = hashInviteToken(input.token);
  const inviteRows = rowsOf<StaffInviteRow>(
    await pg.raw(`select * from "staff_invite" where token_hash = ? limit 1`, [tokenHash])
  );
  const invite = inviteRows[0];
  if (!invite) {
    throw new CheckoutError("UNAUTHORIZED", "This invite link is invalid.", {
      reason: "invite_invalid",
    });
  }
  if (invite.accepted_at) {
    throw new CheckoutError("CONFLICT", "This invite has already been used.", {
      reason: "invite_used",
    });
  }
  if (invite.revoked_at) {
    throw new CheckoutError("UNAUTHORIZED", "This invite has been revoked.", {
      reason: "invite_revoked",
    });
  }
  if (!inviteIsOpen(invite)) {
    throw new CheckoutError("UNPROCESSABLE", "This invite has expired. Ask a Super Admin to resend it.", {
      reason: "invite_expired",
    });
  }
  if (!isStaffRole(invite.role)) {
    throw new CheckoutError("VALIDATION_ERROR", "This invite has an invalid role.");
  }
  const passwordError = validateStaffPassword(input.password, invite.email);
  if (passwordError) throw new CheckoutError("VALIDATION_ERROR", passwordError);

  // Claim the invite atomically before creating external state.
  const claimed = rowsOf<{ id: string }>(
    await pg.raw(
      `update "staff_invite"
          set accepted_at = now(), updated_at = now()
        where id = ? and accepted_at is null and revoked_at is null and expires_at > now()
        returning id`,
      [invite.id]
    )
  );
  if (claimed.length === 0) {
    throw new CheckoutError("UNPROCESSABLE", "This invite is no longer valid.", {
      reason: "invite_unavailable",
    });
  }

  let userId: string | null = null;
  try {
    const existingUser = await findStaffUserByEmail(container, invite.email);
    if (existingUser) {
      throw new CheckoutError("CONFLICT", "This email already has a staff account.", {
        reason: "email_already_staff",
      });
    }

    const userService: any = container.resolve(Modules.USER);
    const createdUsers = await userService.createUsers([
      {
        email: invite.email,
        first_name: input.displayName?.trim() || null,
      },
    ]);
    const users = Array.isArray(createdUsers) ? createdUsers : [createdUsers];
    const user = users[0];
    userId = String(user?.id ?? "");
    if (!userId) throw new Error("USER_CREATE_FAILED");

    const authService: any = container.resolve(Modules.AUTH);
    const registered = await authService.register("emailpass", {
      url: "/admin/staff/invites/accept",
      headers: {},
      query: {},
      body: { email: invite.email, password: input.password },
      protocol: "https",
    });
    if (!registered?.success || !registered?.authIdentity?.id) {
      throw new Error(`AUTH_REGISTER_FAILED: ${registered?.error ?? "unknown"}`);
    }
    const appMetadata = { ...(registered.authIdentity.app_metadata ?? {}), user_id: userId };
    await authService.updateAuthIdentities({
      id: registered.authIdentity.id,
      app_metadata: appMetadata,
    });

    await pg.raw(
      `insert into "staff_profile"
         (user_id, role, display_name, is_active, invited_by, created_at, updated_at)
       values (?, ?, ?, true, ?, now(), now())
       on conflict (user_id) do update
         set role = excluded.role, display_name = excluded.display_name,
             is_active = true, deactivated_at = null, updated_at = now()`,
      [userId, invite.role, input.displayName?.trim() || null, invite.invited_by]
    );
  } catch (error) {
    // Release the invite on failure so it can be retried.
    await pg
      .raw(`update "staff_invite" set accepted_at = null, updated_at = now() where id = ?`, [
        invite.id,
      ])
      .catch(() => undefined);
    if (error instanceof CheckoutError) throw error;
    console.error(`[staff] accept invite failed request_id=${getRequestId({ headers: {} } as any)}`, error);
    throw new CheckoutError("INTERNAL_ERROR", "Could not accept the invite. Please try again.");
  }

  return {
    user_id: userId,
    email: invite.email,
    role: invite.role,
    display_name: input.displayName?.trim() || null,
    invite_id: invite.id,
  };
}

export async function ensureStaffProfile(
  container: MedusaContainer,
  input: { userId: string; role: StaffRole; displayName?: string | null; invitedBy?: string | null }
): Promise<void> {
  const pg = getPg(container);
  await pg.raw(
    `insert into "staff_profile"
       (user_id, role, display_name, is_active, invited_by, created_at, updated_at)
     values (?, ?, ?, true, ?, now(), now())
     on conflict (user_id) do update
       set role = excluded.role, is_active = true, deactivated_at = null, updated_at = now()`,
    [input.userId, input.role, input.displayName ?? null, input.invitedBy ?? null]
  );
}
