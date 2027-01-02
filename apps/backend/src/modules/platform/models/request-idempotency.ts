import { model } from "@medusajs/framework/utils";

/**
 * Idempotency records for privileged admin mutations (staff invites, refunds,
 * shipment creation) keyed by `(scope, key)`.
 */
export const RequestIdempotency = model.define("request_idempotency", {
  id: model.id({ prefix: "idem" }).primaryKey(),
  scope: model.text(),
  key: model.text(),
  request_hash: model.text().nullable(),
  response_status: model.number().nullable(),
  response_body: model.json().nullable(),
});

export default RequestIdempotency;
