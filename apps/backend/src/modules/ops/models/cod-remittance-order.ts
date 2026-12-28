import { model } from "@medusajs/framework/utils";

/**
 * Join table matching remittance to orders (`DATABASE_SCHEMA.md` §5.5).
 */
export const CodRemittanceOrder = model.define("cod_remittance_order", {
  remittance_id: model.text().primaryKey(),
  order_id: model.text().primaryKey(),
  amount_paise: model.number(),
});

export default CodRemittanceOrder;