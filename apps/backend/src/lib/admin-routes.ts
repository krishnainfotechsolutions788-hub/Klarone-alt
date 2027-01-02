import type { PermissionKey } from "@klarone/shared";

/**
 * Central route → permission table for every `/admin/*` route
 * (`AUTHORIZATION_SPEC.md` §7.2–7.3). Any route that does not match a rule is
 * denied (default deny). `custom: true` marks Klarone routes whose handlers
 * write their own domain-specific audit rows; core routes are audited by the
 * RBAC middleware on successful mutations.
 */
export type AdminRequirement =
  | { kind: "permission"; permission: PermissionKey; custom: boolean }
  | { kind: "any_permission"; permissions: PermissionKey[]; custom: boolean }
  | { kind: "authenticated"; custom: boolean }
  | { kind: "invite_accept"; custom: boolean }
  | { kind: "denied"; custom: boolean };

interface Rule {
  methods?: string[];
  re: RegExp;
  req: AdminRequirement;
}

const M = {
  GET: ["GET"],
  POST: ["POST"],
  PATCH: ["PATCH"],
  PUT: ["PUT"],
  DELETE: ["DELETE"],
  WRITE: ["POST", "PATCH", "PUT", "DELETE"],
};

function perm(
  permission: PermissionKey,
  custom = true
): AdminRequirement {
  return { kind: "permission", permission, custom };
}

const SEG = "[^/]+";

const CUSTOM_RULES: Rule[] = [
  // Staff, roles, audit (Super Admin; access/me for any staff)
  {
    methods: ["GET", "POST"],
    re: /^\/admin\/staff\/invites\/accept$/,
    req: { kind: "invite_accept", custom: true },
  },
  {
    methods: M.GET,
    re: /^\/admin\/access\/me$/,
    req: { kind: "authenticated", custom: true },
  },
  {
    methods: M.GET,
    re: /^\/admin\/access\/permissions$/,
    req: perm("roles.read"),
  },
  { methods: M.GET, re: /^\/admin\/staff$/, req: perm("staff.read") },
  { methods: M.GET, re: /^\/admin\/staff\/invites$/, req: perm("staff.read") },
  { methods: M.POST, re: /^\/admin\/staff\/invites$/, req: perm("staff.manage") },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/staff/invites/${SEG}/resend$`),
    req: perm("staff.manage"),
  },
  {
    methods: M.DELETE,
    re: new RegExp(`^/admin/staff/invites/${SEG}$`),
    req: perm("staff.manage"),
  },
  {
    methods: M.PATCH,
    re: new RegExp(`^/admin/staff/${SEG}/role$`),
    req: perm("staff.manage"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/staff/${SEG}/(deactivate|reactivate)$`),
    req: perm("staff.manage"),
  },
  { methods: M.GET, re: /^\/admin\/audit-log$/, req: perm("audit.read") },

  // Catalog / refurb / imports / grades
  { methods: M.GET, re: /^\/admin\/catalog\/quality$/, req: perm("catalog.read") },
  {
    methods: M.PATCH,
    re: new RegExp(`^/admin/catalog/products/${SEG}/refurb-profile$`),
    req: perm("catalog.write"),
  },
  {
    methods: M.PATCH,
    re: new RegExp(`^/admin/catalog/variants/${SEG}/refurb-profile$`),
    req: perm("catalog.write"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/catalog/products/${SEG}/enrich$`),
    req: perm("catalog.enrich"),
  },
  { methods: M.GET, re: /^\/admin\/catalog\/grades$/, req: perm("catalog.read") },
  {
    methods: M.POST,
    re: /^\/admin\/catalog\/grades$/,
    req: perm("catalog.grades.manage"),
  },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/catalog/grades/${SEG}$`),
    req: perm("catalog.read"),
  },
  {
    methods: ["PATCH", "DELETE"],
    re: new RegExp(`^/admin/catalog/grades/${SEG}$`),
    req: perm("catalog.grades.manage"),
  },
  { methods: M.GET, re: /^\/admin\/catalog\/imports$/, req: perm("catalog.read") },
  {
    methods: M.POST,
    re: /^\/admin\/catalog\/imports$/,
    req: perm("catalog.import"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/catalog/imports/${SEG}/apply$`),
    req: perm("catalog.import"),
  },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/catalog/imports/${SEG}$`),
    req: perm("catalog.read"),
  },
  { methods: M.GET, re: /^\/admin\/catalog\/export$/, req: perm("catalog.import") },

  // Search insights / synonyms / reindex
  {
    methods: M.GET,
    re: /^\/admin\/search\/insights$/,
    req: perm("search.insights.read"),
  },
  {
    methods: M.GET,
    re: /^\/admin\/search\/synonyms$/,
    req: perm("search.insights.read"),
  },
  {
    methods: M.POST,
    re: /^\/admin\/search\/synonyms$/,
    req: perm("search.synonyms.manage"),
  },
  {
    methods: ["PATCH", "DELETE"],
    re: new RegExp(`^/admin/search/synonyms/${SEG}$`),
    req: perm("search.synonyms.manage"),
  },
  {
    methods: M.POST,
    re: /^\/admin\/search\/reindex$/,
    req: perm("search.reindex"),
  },

  // AI workspace
  {
    methods: M.GET,
    re: /^\/admin\/ai\/sessions$/,
    req: perm("ai.sessions.read"),
  },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/ai/sessions/${SEG}$`),
    req: perm("ai.sessions.read"),
  },
  { methods: M.GET, re: /^\/admin\/ai\/metrics$/, req: perm("ai.metrics.read") },
  { methods: M.GET, re: /^\/admin\/ai\/usage$/, req: perm("ai.metrics.read") },
  {
    methods: ["GET", "PATCH"],
    re: /^\/admin\/ai\/config$/,
    req: perm("ai.config.manage"),
  },
  {
    methods: ["GET", "POST"],
    re: /^\/admin\/ai\/prompt-versions$/,
    req: perm("ai.prompts.manage"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/ai/prompt-versions/${SEG}/activate$`),
    req: perm("ai.prompts.manage"),
  },
  {
    methods: M.POST,
    re: /^\/admin\/ai\/eval-cases\/export$/,
    req: perm("ai.eval.manage"),
  },
  {
    methods: ["GET", "POST"],
    re: /^\/admin\/ai\/eval-cases$/,
    req: perm("ai.eval.manage"),
  },
  {
    methods: M.PATCH,
    re: new RegExp(`^/admin/ai/eval-cases/${SEG}$`),
    req: perm("ai.eval.manage"),
  },
  {
    methods: M.GET,
    re: /^\/admin\/ai\/eval-runs\/compare$/,
    req: perm("ai.eval.manage"),
  },
  {
    methods: M.GET,
    re: /^\/admin\/ai\/eval-runs$/,
    req: perm("ai.eval.manage"),
  },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/ai/eval-runs/${SEG}$`),
    req: perm("ai.eval.manage"),
  },

  // Order operations
  { methods: M.GET, re: /^\/admin\/orders\/queue$/, req: perm("orders.read") },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/orders/${SEG}/operations$`),
    req: perm("orders.read"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/cod/confirm$`),
    req: perm("orders.cod.confirm"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/cod/cancel$`),
    req: perm("orders.cod.cancel"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/cancel$`),
    req: perm("orders.cancel"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/notes$`),
    req: perm("orders.notes.write"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/shipments$`),
    req: perm("orders.ship"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/return-requests/${SEG}/decision$`),
    req: perm("orders.returns.decide"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/refunds$`),
    req: {
      kind: "any_permission",
      permissions: ["refunds.request", "refunds.process"],
      custom: true,
    },
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/invoice$`),
    req: perm("invoices.manage"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/orders/${SEG}/credit-notes$`),
    req: perm("credit_notes.manage"),
  },

  // Refunds
  { methods: M.GET, re: /^\/admin\/refunds$/, req: perm("refunds.read") },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/refunds/${SEG}/process$`),
    req: perm("refunds.process"),
  },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/refunds/${SEG}$`),
    req: perm("refunds.read"),
  },

  // COD remittances
  {
    methods: ["GET", "POST"],
    re: /^\/admin\/cod\/remittances$/,
    req: perm("cod.remittance.manage"),
  },
  {
    methods: M.POST,
    re: /^\/admin\/cod\/remittances\/sync$/,
    req: perm("cod.remittance.manage"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/cod/remittances/${SEG}/reconcile$`),
    req: perm("cod.remittance.manage"),
  },

  // Invoices / credit notes
  { methods: M.GET, re: /^\/admin\/invoices$/, req: perm("invoices.read") },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/invoices/${SEG}/pdf$`),
    req: perm("invoices.read"),
  },
  {
    methods: M.POST,
    re: new RegExp(`^/admin/invoices/${SEG}/cancel$`),
    req: perm("invoices.manage"),
  },
  { methods: M.GET, re: /^\/admin\/credit-notes$/, req: perm("credit_notes.manage") },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/credit-notes/${SEG}/pdf$`),
    req: perm("invoices.read"),
  },

  // Customer notes
  {
    methods: M.POST,
    re: new RegExp(`^/admin/customers/${SEG}/notes$`),
    req: perm("customers.notes.write"),
  },

  // Insights
  { methods: M.GET, re: /^\/admin\/insights\/export$/, req: perm("insights.export") },
  {
    methods: M.GET,
    re: /^\/admin\/insights\/(sales|funnel|cod|ai-attribution)$/,
    req: perm("insights.read"),
  },

  // Settings
  { methods: M.GET, re: /^\/admin\/settings$/, req: perm("settings.read") },
  { methods: M.PATCH, re: /^\/admin\/settings$/, req: perm("settings.manage") },
  {
    methods: M.GET,
    re: /^\/admin\/settings\/(cod|policies)$/,
    req: perm("settings.read"),
  },
  {
    methods: M.PATCH,
    re: /^\/admin\/settings\/(cod|policies)$/,
    req: perm("settings.manage"),
  },
  {
    methods: M.GET,
    re: /^\/admin\/settings\/tax$/,
    req: perm("settings.read"),
  },
  {
    methods: M.PATCH,
    re: /^\/admin\/settings\/tax$/,
    req: perm("tax.settings.manage"),
  },
  {
    methods: ["GET", "PATCH"],
    re: /^\/admin\/settings\/integrations$/,
    req: perm("integrations.manage"),
  },
];

const CATALOG_GET_PREFIXES = [
  "products",
  "product-variants",
  "product-categories",
  "product-tags",
  "product-types",
  "product-options",
  "collections",
  "price-lists",
  "price-preferences",
  "inventory-items",
  "reservations",
  "uploads",
  "search-indexes",
  "search",
  "campaigns",
  "promotions",
  "currencies",
  "regions",
  "sales-channels",
  "stores",
  "locales",
  "translations",
  "stock-locations",
  "shipping-option-types",
  "shipping-options",
  "shipping-profiles",
  "fulfillment-providers",
  "fulfillment-sets",
];

const ORDER_GET_PREFIXES = [
  "orders",
  "draft-orders",
  "returns",
  "claims",
  "exchanges",
  "fulfillments",
  "order-changes",
  "order-edits",
  "payment-collections",
  "return-reasons",
  "refund-reasons",
];

const ADMIN_CORE_RULES: Rule[] = [
  // Self-service admin user profile: any authenticated staff allowed.
  {
    methods: ["GET", "POST"],
    re: /^\/admin\/users\/me$/,
    req: { kind: "authenticated", custom: false },
  },
  // Invitee acceptance (unregistered auth context; route handles token).
  {
    methods: M.POST,
    re: /^\/admin\/invites\/accept$/,
    req: { kind: "invite_accept", custom: false },
  },
  // Staff administration
  {
    methods: M.GET,
    re: /^\/admin\/(users|invites)(\/.*)?$/,
    req: perm("staff.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/(users|invites)(\/.*)?$/,
    req: perm("staff.manage", false),
  },
  // Audit log is append-only: no write route is permitted through the API.
  {
    methods: M.GET,
    re: /^\/admin\/audit-logs(\/.*)?$/,
    req: perm("audit.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/audit-logs(\/.*)?$/,
    req: { kind: "denied", custom: false },
  },
  // Integration secrets
  {
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    re: /^\/admin\/api-keys(\/.*)?$/,
    req: perm("integrations.manage", false),
  },
  // Catalog & storefront configuration reads/writes
  {
    methods: M.GET,
    re: new RegExp(`^/admin/(${CATALOG_GET_PREFIXES.join("|")})(/.*)?$`),
    req: perm("catalog.read", false),
  },
  {
    methods: M.WRITE,
    re: new RegExp(`^/admin/(${CATALOG_GET_PREFIXES.join("|")})(/.*)?$`),
    req: perm("catalog.write", false),
  },
  // Orders & fulfillment
  {
    methods: M.GET,
    re: /^\/admin\/payments(\/.*)?$/,
    req: perm("orders.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/payments(\/.*)?$/,
    req: perm("refunds.process", false),
  },
  {
    methods: M.GET,
    re: new RegExp(`^/admin/(${ORDER_GET_PREFIXES.join("|")})(/.*)?$`),
    req: perm("orders.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/returns(\/.*)?$/,
    req: perm("orders.returns.decide", false),
  },
  {
    methods: M.WRITE,
    re: new RegExp(`^/admin/(${ORDER_GET_PREFIXES.join("|")})(/.*)?$`),
    req: perm("orders.ship", false),
  },
  // Customers
  {
    methods: M.GET,
    re: /^\/admin\/(customers|customer-groups)(\/.*)?$/,
    req: perm("customers.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/(customers|customer-groups)(\/.*)?$/,
    req: perm("customers.manage", false),
  },
  // Tax configuration
  {
    methods: M.GET,
    re: /^\/admin\/tax-(regions|rates|providers)(\/.*)?$/,
    req: perm("settings.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/tax-(regions|rates|providers)(\/.*)?$/,
    req: perm("tax.settings.manage", false),
  },
  // Everything else under /admin (feature flags, plugins, notifications,
  // workflows, layouts, views) is Super-Admin settings surface.
  {
    methods: M.GET,
    re: /^\/admin\/.+$/,
    req: perm("settings.read", false),
  },
  {
    methods: M.WRITE,
    re: /^\/admin\/.+$/,
    req: perm("settings.manage", false),
  },
];

const ALL_RULES: Rule[] = [...CUSTOM_RULES, ...ADMIN_CORE_RULES];

export function normalizeAdminPath(rawPath: string): string {
  let path = String(rawPath ?? "").split("?")[0] || "/";
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path;
}

export function resolveAdminRequirement(
  method: string,
  rawPath: string
): AdminRequirement | null {
  const upper = String(method || "").toUpperCase();
  const path = normalizeAdminPath(rawPath);
  for (const rule of ALL_RULES) {
    if (rule.methods && !rule.methods.includes(upper)) continue;
    if (rule.re.test(path)) return rule.req;
  }
  return null;
}

/** True for Klarone custom admin routes (handlers write their own audit rows). */
export function isCustomAdminRoute(method: string, rawPath: string): boolean {
  const req = resolveAdminRequirement(method, rawPath);
  if (req) return req.custom;
  const path = normalizeAdminPath(rawPath);
  return (
    /^\/admin\/(staff|access|audit-log|ai|catalog|orders\/queue|orders\/[^/]+\/|refunds|cod|invoices|credit-notes|insights|settings|customers\/[^/]+\/notes|search\/(insights|synonyms|reindex))/.test(
      path
    )
  );
}
