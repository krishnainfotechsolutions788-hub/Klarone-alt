/**
 * Authorization contract (`AUTHORIZATION_SPEC.md` §4–5).
 * 7 staff roles, 40 permission keys, default deny. Shared by backend RBAC
 * middleware, permission tests and admin UI gating (UI is convenience only).
 */
export const STAFF_ROLES = [
  "super_admin",
  "catalog_manager",
  "order_manager",
  "support_agent",
  "finance",
  "developer",
  "analyst",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: "Super Admin",
  catalog_manager: "Catalog Manager",
  order_manager: "Order Manager",
  support_agent: "Support Agent",
  finance: "Finance",
  developer: "Developer",
  analyst: "Analyst",
};

export const PERMISSION_KEYS = [
  "catalog.read",
  "catalog.write",
  "catalog.import",
  "catalog.grades.manage",
  "catalog.enrich",
  "search.insights.read",
  "search.synonyms.manage",
  "search.reindex",
  "orders.read",
  "orders.notes.write",
  "orders.cod.confirm",
  "orders.cod.cancel",
  "orders.cancel",
  "orders.ship",
  "orders.returns.decide",
  "refunds.request",
  "refunds.process",
  "refunds.read",
  "cod.remittance.manage",
  "invoices.read",
  "invoices.manage",
  "credit_notes.manage",
  "customers.read",
  "customers.notes.write",
  "customers.manage",
  "ai.sessions.read",
  "ai.metrics.read",
  "ai.eval.manage",
  "ai.prompts.manage",
  "ai.config.manage",
  "staff.read",
  "staff.manage",
  "audit.read",
  "roles.read",
  "insights.read",
  "insights.export",
  "settings.read",
  "settings.manage",
  "tax.settings.manage",
  "integrations.manage",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

const ROLE_PERMISSION_LIST: Record<StaffRole, PermissionKey[]> = {
  super_admin: [...PERMISSION_KEYS],
  catalog_manager: [
    "catalog.read",
    "catalog.write",
    "catalog.import",
    "catalog.grades.manage",
    "catalog.enrich",
    "search.insights.read",
    "search.synonyms.manage",
    "search.reindex",
  ],
  order_manager: [
    "catalog.read",
    "orders.read",
    "orders.notes.write",
    "orders.cod.confirm",
    "orders.cod.cancel",
    "orders.cancel",
    "orders.ship",
    "orders.returns.decide",
    "refunds.request",
    "refunds.read",
    "cod.remittance.manage",
    "invoices.read",
    "customers.read",
    "customers.notes.write",
    "settings.read",
  ],
  support_agent: [
    "catalog.read",
    "orders.read",
    "orders.notes.write",
    "refunds.read",
    "invoices.read",
    "customers.read",
    "customers.notes.write",
  ],
  finance: [
    "catalog.read",
    "orders.read",
    "refunds.process",
    "refunds.read",
    "cod.remittance.manage",
    "invoices.read",
    "invoices.manage",
    "credit_notes.manage",
    "customers.read",
    "settings.read",
    "tax.settings.manage",
  ],
  developer: [
    "catalog.read",
    "catalog.enrich",
    "search.insights.read",
    "search.synonyms.manage",
    "search.reindex",
    "ai.sessions.read",
    "ai.metrics.read",
    "ai.eval.manage",
    "ai.prompts.manage",
    "ai.config.manage",
  ],
  analyst: [
    "catalog.read",
    "search.insights.read",
    "ai.metrics.read",
    "insights.read",
    "insights.export",
  ],
};

export const ROLE_PERMISSIONS: Record<StaffRole, readonly PermissionKey[]> = Object.freeze(
  Object.fromEntries(
    Object.entries(ROLE_PERMISSION_LIST).map(([role, keys]) => [role, Object.freeze([...keys])])
  ) as Record<StaffRole, readonly PermissionKey[]>
);

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
}

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === "string" && (PERMISSION_KEYS as readonly string[]).includes(value);
}

export function permissionsForRole(role: StaffRole): readonly PermissionKey[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function roleHasPermission(role: StaffRole, permission: PermissionKey): boolean {
  return permissionsForRole(role).includes(permission);
}

/** Safe label for an unknown role value (for audit/admin display). */
export function staffRoleLabel(role: string): string {
  return isStaffRole(role) ? STAFF_ROLE_LABELS[role] : role;
}

export interface RolePermissionMatrixRow {
  permission: PermissionKey;
  roles: Record<StaffRole, boolean>;
}

/** Full role → permission matrix for `GET /admin/access/permissions`. */
export function buildRolePermissionMatrix(): RolePermissionMatrixRow[] {
  return PERMISSION_KEYS.map((permission) => ({
    permission,
    roles: Object.fromEntries(
      STAFF_ROLES.map((role) => [role, ROLE_PERMISSIONS[role].includes(permission)])
    ) as Record<StaffRole, boolean>,
  }));
}

/** Order operations queues (`API_SPEC.md` §7.3). */
export const ORDER_QUEUE_STATUSES = [
  "cod_pending_confirmation",
  "ready_to_ship",
  "in_transit",
  "delivered",
  "rto",
  "return_requested",
  "refund_requested",
] as const;
export type OrderQueueStatus = (typeof ORDER_QUEUE_STATUSES)[number];

import type { ReturnRequestStatus } from "./account.js";
import type { CodStatus } from "./checkout.js";

export const RETURN_REQUEST_STATUSES = [
  "requested",
  "approved",
  "rejected",
  "received",
  "refunded",
  "closed",
] as const satisfies readonly ReturnRequestStatus[];

export const REFUND_METHODS = ["razorpay", "cod_bank_transfer"] as const;
export type RefundMethod = (typeof REFUND_METHODS)[number];

export const REFUND_STATUSES = ["requested", "processing", "processed", "failed"] as const;
export type RefundStatus = (typeof REFUND_STATUSES)[number];

export const COD_STATUSES = [
  "not_applicable",
  "pending_confirmation",
  "confirmed",
  "shipped",
  "delivered",
  "remittance_pending",
  "settled",
  "rto",
  "cancelled",
] as const satisfies readonly CodStatus[];
