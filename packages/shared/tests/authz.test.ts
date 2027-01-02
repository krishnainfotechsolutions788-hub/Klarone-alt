import { describe, expect, it } from "vitest";
import {
  PERMISSION_KEYS,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
  buildRolePermissionMatrix,
  isStaffRole,
  permissionsForRole,
  roleHasPermission,
} from "../src/authz.js";

describe("authorization matrix", () => {
  it("defines exactly 7 roles and 40 unique permission keys", () => {
    expect(STAFF_ROLES).toHaveLength(7);
    expect(PERMISSION_KEYS).toHaveLength(40);
    expect(new Set(PERMISSION_KEYS).size).toBe(40);
  });

  it("gives Super Admin every permission", () => {
    expect(permissionsForRole("super_admin")).toHaveLength(40);
    for (const key of PERMISSION_KEYS) {
      expect(roleHasPermission("super_admin", key)).toBe(true);
    }
  });

  it("matches representative role matrix entries", () => {
    expect(roleHasPermission("catalog_manager", "catalog.write")).toBe(true);
    expect(roleHasPermission("catalog_manager", "orders.read")).toBe(false);
    expect(roleHasPermission("catalog_manager", "refunds.process")).toBe(false);

    expect(roleHasPermission("order_manager", "orders.cod.confirm")).toBe(true);
    expect(roleHasPermission("order_manager", "refunds.request")).toBe(true);
    expect(roleHasPermission("order_manager", "refunds.process")).toBe(false);
    expect(roleHasPermission("order_manager", "invoices.manage")).toBe(false);
    expect(roleHasPermission("order_manager", "settings.read")).toBe(true);
    expect(roleHasPermission("order_manager", "settings.manage")).toBe(false);

    expect(roleHasPermission("support_agent", "orders.read")).toBe(true);
    expect(roleHasPermission("support_agent", "orders.notes.write")).toBe(true);
    expect(roleHasPermission("support_agent", "orders.cancel")).toBe(false);
    expect(roleHasPermission("support_agent", "invoices.read")).toBe(true);

    expect(roleHasPermission("finance", "refunds.process")).toBe(true);
    expect(roleHasPermission("finance", "invoices.manage")).toBe(true);
    expect(roleHasPermission("finance", "credit_notes.manage")).toBe(true);
    expect(roleHasPermission("finance", "tax.settings.manage")).toBe(true);
    expect(roleHasPermission("finance", "catalog.write")).toBe(false);

    expect(roleHasPermission("developer", "ai.config.manage")).toBe(true);
    expect(roleHasPermission("developer", "search.reindex")).toBe(true);
    expect(roleHasPermission("developer", "orders.read")).toBe(false);
    expect(roleHasPermission("developer", "settings.read")).toBe(false);

    expect(roleHasPermission("analyst", "insights.read")).toBe(true);
    expect(roleHasPermission("analyst", "insights.export")).toBe(true);
    expect(roleHasPermission("analyst", "ai.metrics.read")).toBe(true);
    expect(roleHasPermission("analyst", "ai.sessions.read")).toBe(false);
    expect(roleHasPermission("analyst", "orders.read")).toBe(false);
  });

  it("keeps Super-Admin-only permissions exclusive", () => {
    for (const key of [
      "staff.read",
      "staff.manage",
      "audit.read",
      "roles.read",
      "settings.manage",
      "integrations.manage",
    ] as const) {
      for (const role of STAFF_ROLES) {
        expect(roleHasPermission(role, key)).toBe(role === "super_admin");
      }
    }
  });

  it("builds the full matrix and validates roles", () => {
    const rows = buildRolePermissionMatrix();
    expect(rows).toHaveLength(40);
    expect(rows.every((row) => Object.keys(row.roles).length === 7)).toBe(true);
    expect(ROLE_PERMISSIONS.analyst).not.toContain("ai.sessions.read");
    expect(isStaffRole("finance")).toBe(true);
    expect(isStaffRole("root")).toBe(false);
  });
});
