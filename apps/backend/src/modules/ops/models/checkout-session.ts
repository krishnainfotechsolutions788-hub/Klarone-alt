import { model } from "@medusajs/framework/utils";

/**
 * Checkout attempt / idempotency record (Phase 4).
 *
 * One row per `Idempotency-Key` from the storefront checkout. Tracks the
 * server-computed amount snapshot, Razorpay order/payment identifiers, and the
 * placed Medusa order for both prepaid and COD attempts. Also used for the
 * COD auto-cancel and pending-payment expiry jobs.
 */
export const CheckoutSession = model.define("checkout_session", {
  id: model.id({ prefix: "chks" }).primaryKey(),
  idempotency_key: model.text().unique(),
  cart_id: model.text(),
  payment_method: model.text(),
  status: model.text().default("pending_payment"),
  email: model.text(),
  phone: model.text(),
  shipping_address: model.json(),
  billing_address: model.json().nullable(),
  buyer_gstin: model.text().nullable(),
  legal_business_name: model.text().nullable(),
  state_code: model.text().nullable(),
  amount_paise: model.number().default(0),
  cod_fee_paise: model.number().default(0),
  razorpay_order_id: model.text().nullable(),
  razorpay_payment_id: model.text().nullable(),
  order_id: model.text().nullable(),
  failure_reason: model.text().nullable(),
  expires_at: model.dateTime().nullable(),
  completed_at: model.dateTime().nullable(),
});

export default CheckoutSession;
