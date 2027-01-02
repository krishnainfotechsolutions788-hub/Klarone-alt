import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const adminRoutesModule = await import(
  pathToFileURL(path.join(backendDir, "src/lib/admin-routes.ts")).href
);
const { resolveAdminRequirement, isCustomAdminRoute } = adminRoutesModule;
const shared = await import("@klarone/shared");
const PERMISSION_KEYS = new Set(shared.PERMISSION_KEYS);

const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function walkRouteFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkRouteFiles(full, out);
    else if (entry.name === "route.ts" || entry.name === "route.js") out.push(full);
  }
  return out;
}

function pathFromRouteFile(rootDir, file) {
  const rel = path.relative(rootDir, file).replace(/\\/g, "/");
  const withoutFile = rel.replace(/\/?route\.(ts|js)$/, "");
  const segments = withoutFile
    .split("/")
    .filter(Boolean)
    .map((segment) => (segment.startsWith("[") ? "test-id" : segment));
  return `/admin${segments.length ? "/" + segments.join("/") : ""}`;
}

function methodsFromTs(text) {
  const methods = new Set();
  for (const method of HTTP_METHODS) {
    const fnRe = new RegExp(`export\\s+async\\s+function\\s+${method}\\b`);
    const constRe = new RegExp(`export\\s+const\\s+${method}\\b`);
    if (fnRe.test(text) || constRe.test(text)) methods.add(method);
  }
  return methods;
}

function methodsFromJs(text) {
  const methods = new Set();
  for (const match of text.matchAll(
    /exports\.(GET|POST|PUT|PATCH|DELETE)\s*=\s*(?!void\b|undefined\b)[A-Za-z_$][\w$]*|exports\.(GET|POST|PUT|PATCH|DELETE)\s*=\s*async\b/g
  )) {
    methods.add(match[1] || match[2]);
  }
  return methods;
}

function assertMapped(method, routePath, { custom, source }) {
  const requirement = resolveAdminRequirement(method, routePath);
  assert.ok(
    requirement,
    `${source}: ${method} ${routePath} has no permission mapping (default deny)`
  );
  if (custom) {
    assert.equal(
      requirement.custom,
      true,
      `${source}: custom route ${method} ${routePath} must be marked custom`
    );
    assert.equal(
      isCustomAdminRoute(method, routePath),
      true,
      `${source}: isCustomAdminRoute false for ${method} ${routePath}`
    );
  }
  if (requirement.kind === "permission") {
    assert.ok(
      PERMISSION_KEYS.has(requirement.permission),
      `${source}: ${method} ${routePath} maps to unknown permission ${requirement.permission}`
    );
  }
  if (requirement.kind === "any_permission") {
    assert.ok(requirement.permissions.length > 0);
    for (const permission of requirement.permissions) {
      assert.ok(PERMISSION_KEYS.has(permission));
    }
  }
  return requirement;
}

test("every custom admin route handler maps to an explicit RBAC requirement", () => {
  const adminDir = path.join(backendDir, "src/api/admin");
  const files = walkRouteFiles(adminDir).filter((file) => file.endsWith("route.ts"));
  assert.ok(files.length > 0, "expected custom admin route files");

  const problems = [];
  for (const file of files) {
    const routePath = pathFromRouteFile(adminDir, file);
    const methods = methodsFromTs(fs.readFileSync(file, "utf8"));
    if (methods.size === 0) {
      problems.push(`${path.relative(backendDir, file)} exports no HTTP method`);
      continue;
    }
    for (const method of methods) {
      try {
        assertMapped(method, routePath, {
          custom: true,
          source: path.relative(backendDir, file),
        });
      } catch (error) {
        problems.push(error.message);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("every installed Medusa core admin route maps to an RBAC requirement", () => {
  const coreAdminDir = path.join(
    backendDir,
    "node_modules",
    "@medusajs",
    "medusa",
    "dist",
    "api",
    "admin"
  );
  assert.ok(
    fs.existsSync(coreAdminDir),
    `Medusa admin dist directory not found at ${coreAdminDir}`
  );
  const files = walkRouteFiles(coreAdminDir).filter((file) => file.endsWith("route.js"));
  assert.ok(files.length > 200, `expected Medusa core admin routes, found ${files.length}`);

  const problems = [];
  let methodCount = 0;
  const denied = [];
  for (const file of files) {
    const routePath = pathFromRouteFile(coreAdminDir, file);
    const methods = methodsFromJs(fs.readFileSync(file, "utf8"));
    if (methods.size === 0) {
      problems.push(`${path.relative(coreAdminDir, file)} exports no HTTP method`);
      continue;
    }
    for (const method of methods) {
      methodCount += 1;
      try {
        const requirement = assertMapped(method, routePath, {
          custom: false,
          source: path.relative(coreAdminDir, file),
        });
        if (requirement.kind === "denied") {
          denied.push(`${method} ${routePath}`);
        }
      } catch (error) {
        problems.push(error.message);
      }
    }
  }
  assert.deepEqual(problems, []);
  assert.ok(methodCount > 300, `unexpectedly few core route methods: ${methodCount}`);
  // The only intentionally denied routes are writes to the append-only audit log.
  for (const entry of denied) {
    assert.match(entry, /^(POST|PUT|PATCH|DELETE) \/admin\/audit-logs/);
  }
});

test("representative route requirements follow AUTHORIZATION_SPEC", () => {
  const checks = [
    ["GET", "/admin/access/me", { kind: "authenticated" }],
    ["GET", "/admin/access/permissions", { kind: "permission", permission: "roles.read" }],
    ["GET", "/admin/staff", { kind: "permission", permission: "staff.read" }],
    ["POST", "/admin/staff/invites", { kind: "permission", permission: "staff.manage" }],
    ["GET", "/admin/staff/invites/accept", { kind: "invite_accept" }],
    ["POST", "/admin/staff/invites/accept", { kind: "invite_accept" }],
    ["GET", "/admin/audit-log", { kind: "permission", permission: "audit.read" }],
    ["GET", "/admin/catalog/quality", { kind: "permission", permission: "catalog.read" }],
    ["POST", "/admin/catalog/imports", { kind: "permission", permission: "catalog.import" }],
    ["POST", "/admin/catalog/products/p_1/enrich", { kind: "permission", permission: "catalog.enrich" }],
    ["GET", "/admin/search/synonyms", { kind: "permission", permission: "search.insights.read" }],
    ["POST", "/admin/search/reindex", { kind: "permission", permission: "search.reindex" }],
    ["GET", "/admin/ai/sessions", { kind: "permission", permission: "ai.sessions.read" }],
    ["GET", "/admin/ai/metrics", { kind: "permission", permission: "ai.metrics.read" }],
    ["PATCH", "/admin/ai/config", { kind: "permission", permission: "ai.config.manage" }],
    ["POST", "/admin/orders/o_1/cod/confirm", { kind: "permission", permission: "orders.cod.confirm" }],
    ["POST", "/admin/orders/o_1/refunds", { kind: "any_permission" }],
    ["POST", "/admin/refunds/r_1/process", { kind: "permission", permission: "refunds.process" }],
    ["POST", "/admin/orders/o_1/shipments", { kind: "permission", permission: "orders.ship" }],
    ["POST", "/admin/cod/remittances/r_1/reconcile", { kind: "permission", permission: "cod.remittance.manage" }],
    ["POST", "/admin/invoices/i_1/cancel", { kind: "permission", permission: "invoices.manage" }],
    ["GET", "/admin/orders", { kind: "permission", permission: "orders.read", custom: false }],
    ["POST", "/admin/products", { kind: "permission", permission: "catalog.write", custom: false }],
    ["DELETE", "/admin/audit-logs/a_1", { kind: "denied", custom: false }],
    ["GET", "/admin/unknown-feature", { kind: "permission", permission: "settings.read", custom: false }],
  ];
  for (const [method, routePath, expected] of checks) {
    const requirement = resolveAdminRequirement(method, routePath);
    assert.ok(requirement, `${method} ${routePath} should resolve`);
    assert.equal(requirement.kind, expected.kind, `${method} ${routePath} kind`);
    if (expected.permission) {
      assert.equal(requirement.permission, expected.permission, `${method} ${routePath}`);
    }
    if (expected.custom !== undefined) {
      assert.equal(requirement.custom, expected.custom, `${method} ${routePath} custom`);
    }
  }
});

test("unmapped non-admin-style paths fail closed", () => {
  assert.equal(resolveAdminRequirement("GET", "/adminx/foo"), null);
  assert.equal(resolveAdminRequirement("GET", "/store/products"), null);
});
