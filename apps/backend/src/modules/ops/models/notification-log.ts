import { model } from "@medusajs/framework/utils";

/**
 * Idempotent transactional email log (Phase 4, PAYMENT_SPEC.md §6.2, FR-027).
 * One row per `(order_id, template)` so webhook retries never duplicate emails.
 */
export const NotificationLog = model.define("notification_log", {
  id: model.id({ prefix: "ntf" }).primaryKey(),
  order_id: model.text(),
  template: model.text(),
  recipient: model.text(),
  status: model.text().default("pending"),
  provider_id: model.text().nullable(),
  error: model.text().nullable(),
  sent_at: model.dateTime().nullable(),
});

export default NotificationLog;
