import { model } from "@medusajs/framework/utils";

/**
 * Append-only audit trail for privileged mutations (`AUTHORIZATION_SPEC.md`
 * §10). Text id follows the repo's DML convention (see `import_row_error`).
 */
export const AuditLog = model.define("audit_log", {
  id: model.id({ prefix: "aud" }).primaryKey(),
  actor_user_id: model.text().nullable(),
  actor_role: model.text().nullable(),
  action: model.text(),
  resource_type: model.text(),
  resource_id: model.text(),
  before_state: model.json().nullable(),
  after_state: model.json().nullable(),
  ip_hash: model.text().nullable(),
  request_id: model.text().nullable(),
});

export default AuditLog;
