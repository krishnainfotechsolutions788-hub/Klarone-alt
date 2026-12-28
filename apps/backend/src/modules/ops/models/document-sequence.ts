import { model } from "@medusajs/framework/utils";

/**
 * Gap-free sequential numbering per financial year (`DATABASE_SCHEMA.md` §5.5).
 */
export const DocumentSequence = model.define("document_sequence", {
  doc_type: model.text().primaryKey(),
  financial_year: model.text().primaryKey(),
  prefix: model.text(),
  next_number: model.number().default(1),
});

export default DocumentSequence;