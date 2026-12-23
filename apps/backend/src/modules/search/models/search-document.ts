import { model } from "@medusajs/framework/utils";

/**
 * One row per product, rebuilt by the enrichment pipeline
 * (`DATABASE_SCHEMA.md` §5.2, `SEARCH_SPEC.md` §4). The generated `tsv`
 * column and the `vector(768)` embedding column are managed in raw SQL by the
 * migration because the Medusa model DSL has no vector type.
 */
export const SearchDocument = model.define("search_document", {
  product_id: model.text().primaryKey(),
  title: model.text(),
  brand: model.text(),
  model: model.text(),
  category_handles: model.array(),
  search_summary: model.text(),
  use_case_tags: model.array(),
  specs: model.json(),
  min_price_paise: model.number(),
  in_stock: model.boolean().default(false),
  max_battery_health_pct: model.number().default(0),
  min_grade_rank: model.number().default(99),
  warranty_months: model.number().default(0),
  embedding_model: model.text().nullable(),
  index_version: model.number().default(0),
});

export default SearchDocument;
