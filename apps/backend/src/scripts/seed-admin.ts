import type { ExecArgs } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { getPg, rowsOf } from "../lib/pg";
import { ensureStaffProfile, isValidEmail, normalizeStaffEmail, validateStaffPassword } from "../lib/staff";

/**
 * Seeds the first Super Admin (no public admin signup).
 *
 * Usage:
 *   KLARONE_SUPER_ADMIN_EMAIL=admin@klarone.in \
 *   KLARONE_SUPER_ADMIN_PASSWORD='<min 12 chars>' \
 *   KLARONE_SUPER_ADMIN_NAME='Founder' \
 *   pnpm --filter @klarone/backend seed:admin
 *
 * Safe to re-run: if the user already exists, it ensures the active
 * `super_admin` staff profile (and links a missing emailpass identity only
 * when creating a new user).
 */
export default async function seedAdmin({ container }: ExecArgs) {
  const email = normalizeStaffEmail(process.env.KLARONE_SUPER_ADMIN_EMAIL);
  const password = process.env.KLARONE_SUPER_ADMIN_PASSWORD ?? "";
  const displayName = process.env.KLARONE_SUPER_ADMIN_NAME?.trim() || "Super Admin";
  if (!email || !isValidEmail(email)) {
    throw new Error("KLARONE_SUPER_ADMIN_EMAIL must be a valid email address.");
  }
  const passwordError = validateStaffPassword(password, email);
  if (passwordError) {
    throw new Error(`KLARONE_SUPER_ADMIN_PASSWORD invalid: ${passwordError}`);
  }

  const pg = getPg(container);
  const existing = rowsOf<{ id: string }>(
    await pg.raw(`select id from "user" where lower(email) = ? and deleted_at is null limit 1`, [
      email,
    ])
  );
  let userId = existing[0]?.id ?? "";

  if (!userId) {
    const userService: any = container.resolve(Modules.USER);
    const createdUsers = await userService.createUsers([{ email, first_name: displayName }]);
    const users = Array.isArray(createdUsers) ? createdUsers : [createdUsers];
    const user = users[0];
    userId = String(user?.id ?? "");
    if (!userId) throw new Error("Failed to create admin user.");

    const authService: any = container.resolve(Modules.AUTH);
    const registered = await authService.register("emailpass", {
      url: "/admin/seed",
      headers: {},
      query: {},
      body: { email, password },
      protocol: "https",
    });
    if (!registered?.success || !registered?.authIdentity?.id) {
      throw new Error(`Failed to register emailpass credentials: ${registered?.error ?? "unknown"}`);
    }
    await authService.updateAuthIdentities({
      id: registered.authIdentity.id,
      app_metadata: { ...(registered.authIdentity.app_metadata ?? {}), user_id: userId },
    });
    console.log(`[seed-admin] created admin user ${email} (${userId})`);
  } else {
    console.log(`[seed-admin] user ${email} already exists (${userId}); ensuring Super Admin profile`);
  }

  await ensureStaffProfile(container, {
    userId,
    role: "super_admin",
    displayName,
    invitedBy: null,
  });
  console.log(`[seed-admin] staff_profile active role=super_admin [seed]`);
}
