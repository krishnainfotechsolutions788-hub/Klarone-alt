/**
 * Admin UI mirror of the shared RBAC role list.
 *
 * The admin extension is bundled by Vite, which cannot statically resolve named
 * exports from the CommonJS `@klarone/shared` build in dev. The backend remains
 * the source of truth for authorization; these constants only render labels and
 * role pickers.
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

export function isStaffRole(value: string): value is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(value);
}
