import { model } from "@medusajs/framework/utils";

/**
 * Customer post-purchase requests (`DATABASE_SCHEMA.md` §5.5, `PAYMENT_SPEC.md` §8).
 *
 * `request_type` distinguishes cancellation requests (before dispatch) from
 * return requests (after delivery); admin decision UI/refunds land in Phase 7.
 */
export const ReturnRequest = model.define("return_request", {
  id: model.id().primaryKey(),
  order_id: model.text(),
  customer_id: model.text().nullable(),
  request_type: model.text().default("return"),
  reason_code: model.text(),
  notes: model.text().nullable(),
  photo_object_keys: model.json().nullable(),
  status: model.text().default("requested"),
  decided_by: model.text().nullable(),
  decided_at: model.dateTime().nullable(),
  medusa_return_id: model.text().nullable(),
});

export default ReturnRequest;
