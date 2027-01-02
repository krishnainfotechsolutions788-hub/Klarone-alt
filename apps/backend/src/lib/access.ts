import { createHash, randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  permissionsForRole,
  isStaffRole,
  staffRoleLabel,
  type PermissionKey,
  type StaffRole,
} from "@klarone/shared";
import { getRequestId, sendError } from "./api";
import { readBearerToken, verifyHs256Jwt } from "./auth-tokens";
import { getPg, rowsOf } from "./pg";
import { enforceRateLimit, clientIp } from "./rate-limit";
import {
  isCustomAdminRoute,
  normalizeAdminPath,
  resolveAdminRequirement,
  type AdminRequirement,
} from "./admin-routes";

export interface AdminActor {
  userId: string;
  role: StaffRole;
  displayName: string | null;
  permissions: PermissionKey[];
}

export interface AdminAuthContext {
  actor_id: string;
  actor_type: string;
  auth_identity_id?: string;
  [key: string]: unknown;
}

const MUTATING_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function jwtSecret(): string {
  return process.env.JWT_SECRET || "supersecret";
}

function ipHash(ip: string): string {
  const salt = process.env.AUDIT_IP_SALT || jwtSecret();
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

/** Masks secret-bearing fields before persisting audit before/after states. */
export function redactAuditValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.map((entry) => redactAuditValue(entry));
  if (typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (/secret|password|token_hash|authorization|api_key/i.test(key)) {
      out[key] = "[redacted]";
    } else if (
      /(^|_)key$/.test(key) &&
      !["permission_key", "idempotency_key", "file_object_key", "pdf_object_key", "object_key"].includes(key)
    ) {
      out[key] = "[redacted]";
    } else {
      out[key] = redactAuditValue(entry);
    }
  }
  return out;
}

export interface AuditInput {
  actor?: AdminActor | null;
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  before?: unknown;
  after?: unknown;
  requestId?: string | null;
  ip?: string | null;
}

/** Append-only audit write (`AUTHORIZATION_SPEC.md` §10). */
export async function writeAuditLog(
  container: MedusaContainer,
  req: any,
  input: AuditInput
): Promise<string> {
  const pg = getPg(container);
  const id = `aud_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const actorUserId = input.actor?.userId ?? input.actorUserId ?? null;
  const actorRole = input.actor?.role ?? input.actorRole ?? null;
  const requestId = input.requestId ?? (req ? getRequestId(req) : null);
  const ip = input.ip ?? (req ? clientIp(req) : null);
  await pg.raw(
    `insert into "audit_log"
       (id, actor_user_id, actor_role, action, resource_type, resource_id,
        before_state, after_state, ip_hash, request_id, created_at)
     values (?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, now())`,
    [
      id,
      actorUserId,
      actorRole,
      input.action,
      input.resourceType,
      input.resourceId,
      input.before === undefined ? null : JSON.stringify(redactAuditValue(input.before)),
      input.after === undefined ? null : JSON.stringify(redactAuditValue(input.after)),
      ip ? ipHash(ip) : null,
      requestId,
    ]
  );
  return id;
}

export async function loadAdminActor(
  container: MedusaContainer,
  userId: string
): Promise<AdminActor | null> {
  const pg = getPg(container);
  const rows = rowsOf<{
    user_id: string;
    role: string;
    display_name: string | null;
    is_active: boolean;
  }>(
    await pg.raw(
      `select user_id, role, display_name, is_active
         from "staff_profile" where user_id = ? limit 1`,
      [userId]
    )
  );
  const profile = rows[0];
  if (!profile || !profile.is_active) return null;
  if (!isStaffRole(profile.role)) return null;
  const role = profile.role;
  const permissionRows = rowsOf<{ permission_key: string }>(
    await pg.raw(`select permission_key from "role_permission" where role = ?`, [role])
  );
  const permissions = (
    permissionRows.length > 0
      ? permissionRows.map((row) => row.permission_key)
      : [...permissionsForRole(role)]
  ) as PermissionKey[];
  return {
    userId: profile.user_id,
    role,
    displayName: profile.display_name ?? null,
    permissions,
  };
}

export function adminActorOf(req: any): AdminActor | null {
  return (req as any).admin_actor ?? null;
}

export function adminHasPermission(req: any, permission: PermissionKey): boolean {
  const actor = adminActorOf(req);
  return Boolean(actor && actor.permissions.includes(permission));
}

function extractAdminAuthContext(req: any): AdminAuthContext | null {
  const sessionContext = req?.session?.auth_context;
  if (
    sessionContext &&
    sessionContext.actor_type === "user" &&
    typeof sessionContext.actor_id === "string" &&
    sessionContext.actor_id
  ) {
    return sessionContext as AdminAuthContext;
  }
  const token = readBearerToken(req);
  if (!token) return null;
  const claims = verifyHs256Jwt(token, jwtSecret());
  if (!claims) return null;
  if (claims.actor_type !== "user") return null;
  if (typeof claims.actor_id !== "string" || !claims.actor_id) return null;
  return claims as AdminAuthContext;
}

function requirementPermissions(req: AdminRequirement): PermissionKey[] {
  if (req.kind === "permission") return [req.permission];
  if (req.kind === "any_permission") return req.permissions;
  return [];
}

/**
 * Single guard for every `/admin/*` request:
 * authentication (standard error bodies) → per-user rate limit → active staff
 * profile → route permission check (default deny) → denial audit + generic
 * mutation audit for core routes.
 */
export async function adminAccessMiddleware(
  req: any,
  res: any,
  next: (err?: unknown) => void
): Promise<void> {
  const method = String(req.method || "GET").toUpperCase();
  const path = normalizeAdminPath(req.path || req.url || "/admin");
  const requirement = resolveAdminRequirement(method, path);

  // Public token-based invite acceptance (handler validates the single-use token).
  if (requirement?.kind === "invite_accept") {
    next();
    return;
  }

  const auth = extractAdminAuthContext(req);
  if (!auth) {
    sendError(req, res, "UNAUTHORIZED", "Authentication required.");
    return;
  }
  req.auth_context = auth;

  if (
    !enforceRateLimit(req, res, {
      name: "admin",
      limit: 300,
      identifier: auth.actor_id,
    })
  ) {
    return;
  }

  const actor = await loadAdminActor(req.scope, auth.actor_id).catch((error) => {
    console.error("[access] failed to load staff profile", error);
    return null;
  });

  if (!actor) {
    // Account may exist but has no active staff profile (or was deactivated).
    try {
      await writeAuditLog(req.scope, req, {
        actorUserId: auth.actor_id,
        actorRole: null,
        action: "access.denied",
        resourceType: "route",
        resourceId: `${method} ${path}`,
        after: { reason: "inactive_or_unknown_staff_profile" },
      });
    } catch {
      // never mask the 403 if audit write fails
    }
    sendError(req, res, "FORBIDDEN", "You do not have access to this action.");
    return;
  }
  (req as any).admin_actor = actor;

  if (!requirement) {
    await writeAuditLog(req.scope, req, {
      actor,
      action: "access.denied",
      resourceType: "route",
      resourceId: `${method} ${path}`,
      after: { reason: "route_not_mapped" },
    }).catch(() => undefined);
    sendError(req, res, "FORBIDDEN", "You do not have permission to perform this action.");
    return;
  }

  if (requirement.kind === "authenticated") {
    next();
    return;
  }

  if (requirement.kind === "denied") {
    await writeAuditLog(req.scope, req, {
      actor,
      action: "access.denied",
      resourceType: "route",
      resourceId: `${method} ${path}`,
      after: { reason: "route_explicitly_denied" },
    }).catch(() => undefined);
    sendError(req, res, "FORBIDDEN", "You do not have permission to perform this action.");
    return;
  }

  const needed = requirementPermissions(requirement);
  const allowed = needed.some((permission) => actor.permissions.includes(permission));
  if (!allowed) {
    await writeAuditLog(req.scope, req, {
      actor,
      action: "access.denied",
      resourceType: "route",
      resourceId: `${method} ${path}`,
      after: {
        reason: "missing_permission",
        required_permissions: needed,
      },
    }).catch(() => undefined);
    sendError(req, res, "FORBIDDEN", "You do not have permission to perform this action.");
    return;
  }

  // Generic audit for successful mutations on Medusa core admin routes.
  const custom = requirement.custom || isCustomAdminRoute(method, path);
  if (!custom && MUTATING_METHODS.has(method)) {
    res.on("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        writeAuditLog(req.scope, req, {
          actor,
          action: "admin.core_mutation",
          resourceType: "route",
          resourceId: `${method} ${path}`,
          after: { status: res.statusCode },
        }).catch((error) => {
          console.error("[access] core mutation audit failed", error);
        });
      }
    });
  }

  next();
}

/** Standard payload for `GET /admin/access/me`. */
export function accessMePayload(actor: AdminActor) {
  return {
    user_id: actor.userId,
    role: actor.role,
    role_label: staffRoleLabel(actor.role),
    display_name: actor.displayName,
    permissions: [...actor.permissions].sort(),
  };
}
