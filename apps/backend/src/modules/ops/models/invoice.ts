import { model } from "@medusajs/framework/utils";

/**
 * GST invoice (`DATABASE_SCHEMA.md` §5.5).
 */
export const Invoice = model.define("invoice", {
  id: model.id().primaryKey(),
  invoice_number: model.text().unique(),
  order_id: model.text().unique(),
  invoice_date: model.dateTime(),
  place_of_supply_state_code: model.text(),
  seller_legal_name: model.text(),
  seller_gstin: model.text(),
  seller_address: model.text(),
  buyer_name: model.text(),
  buyer_address: model.text(),
  buyer_gstin: model.text().nullable(),
  line_items: model.json(),
  taxable_value_paise: model.number(),
  cgst_paise: model.number(),
  sgst_paise: model.number(),
  igst_paise: model.number(),
  total_paise: model.number(),
  tax_rate_pct: model.number(),
  pdf_object_key: model.text(),
  status: model.text().default("issued"),
  issued_at: model.dateTime(),
});

export default Invoice;