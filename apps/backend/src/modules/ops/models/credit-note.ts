import { model } from "@medusajs/framework/utils";

/**
 * Credit note (`DATABASE_SCHEMA.md` §5.5).
 */
export const CreditNote = model.define("credit_note", {
  id: model.id().primaryKey(),
  credit_note_number: model.text().unique(),
  invoice_id: model.text(),
  order_id: model.text(),
  refund_id: model.text(),
  reason: model.text(),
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

export default CreditNote;