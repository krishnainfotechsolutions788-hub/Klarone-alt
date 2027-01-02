import { model } from "@medusajs/framework/utils";

/**
 * Refund execution details (`DATABASE_SCHEMA.md` §5.5). Extends the refund
 * lifecycle with provider IDs, payout reference and status/idempotency.
 */
export const RefundDetail = model.define("refund_detail", {
  id: model.id({ prefix: "rfnd" }).primaryKey(),
  order_id: model.text(),
  medusa_refund_id: model.text().nullable(),
  amount_paise: model.number(),
  method: model.text(),
  razorpay_refund_id: model.text().nullable(),
  payout_reference: model.text().nullable(),
  status: model.text().default("requested"),
  reason: model.text(),
  requested_by: model.text().nullable(),
  processed_by: model.text().nullable(),
  processed_at: model.dateTime().nullable(),
  failure_reason: model.text().nullable(),
  idempotency_key: model.text().nullable(),
});

export default RefundDetail;
