import { model } from "@medusajs/framework/utils";

/**
 * Inbound webhook idempotency + audit (`DATABASE_SCHEMA.md` §5.6, FR-026).
 * Unique `(provider, event_id)` is enforced by the migration index.
 */
export const WebhookEvent = model.define("webhook_event", {
  id: model.id({ prefix: "whev" }).primaryKey(),
  provider: model.text(),
  event_id: model.text(),
  event_type: model.text().nullable(),
  payload: model.json().nullable(),
  signature_valid: model.boolean().default(false),
  status: model.text().default("received"),
  error: model.text().nullable(),
  processed_at: model.dateTime().nullable(),
});

export default WebhookEvent;
