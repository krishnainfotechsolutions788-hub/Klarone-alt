import { model } from "@medusajs/framework/utils";

/**
 * COD and exception operations per order (`DATABASE_SCHEMA.md` §5.5).
 */
export const OrderOperations = model.define("order_operations", {
  order_id: model.text().primaryKey(),
  payment_method: model.text().default("prepaid"),
  cod_status: model.text().default("not_applicable"),
  cod_fee_paise: model.number().default(0),
  cod_amount_due_paise: model.number().default(0),
  confirmation_due_at: model.dateTime().nullable(),
  confirmed_by: model.text().nullable(),
  confirmed_at: model.dateTime().nullable(),
  rto_reason: model.text().nullable(),
  rto_initiated_at: model.dateTime().nullable(),
  notes: model.text().nullable(),
});

export default OrderOperations;