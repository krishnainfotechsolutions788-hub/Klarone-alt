import { model } from "@medusajs/framework/utils";

/**
 * Shiprocket COD remittance batches (`DATABASE_SCHEMA.md` §5.5).
 */
export const CodRemittance = model.define("cod_remittance", {
  id: model.id().primaryKey(),
  shiprocket_remittance_id: model.text().unique(),
  amount_paise: model.number(),
  remitted_at: model.dateTime(),
  reference: model.text(),
  status: model.text().default("received"),
  reconciled_by: model.text().nullable(),
  reconciled_at: model.dateTime().nullable(),
});

export default CodRemittance;