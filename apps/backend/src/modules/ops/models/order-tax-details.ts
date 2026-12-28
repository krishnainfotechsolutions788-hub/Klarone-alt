import { model } from "@medusajs/framework/utils";

/**
 * Billing details captured at checkout for GST invoicing (`DATABASE_SCHEMA.md` §5.5).
 */
export const OrderTaxDetails = model.define("order_tax_details", {
  order_id: model.text().primaryKey(),
  buyer_gstin: model.text().nullable(),
  legal_business_name: model.text().nullable(),
  place_of_supply_state_code: model.text(),
  is_business_order: model.boolean().default(false),
  invoice_email: model.text().nullable(),
});

export default OrderTaxDetails;