import { model } from "@medusajs/framework/utils";

/**
 * Admin-managed synonym expansions (`DATABASE_SCHEMA.md` §5.2,
 * `SEARCH_SPEC.md` §8). Loaded at query time; edits apply immediately.
 */
export const SearchSynonym = model.define("search_synonym", {
  id: model.id({ prefix: "syn" }).primaryKey(),
  term: model.text(),
  synonyms: model.array(),
  is_active: model.boolean().default(true),
  created_by: model.text().nullable(),
});

export default SearchSynonym;
