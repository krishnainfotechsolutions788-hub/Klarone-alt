import { MedusaService } from "@medusajs/framework/utils";
import { SearchDocument, SearchSynonym } from "./models";

/**
 * Search module (`DATABASE_SCHEMA.md` §5.2).
 * Registers `search_document` and `search_synonym`; `search_log` is written
 * with raw SQL (bigint identity PK, not a Medusa DML model).
 */
class SearchModuleService extends MedusaService({
  SearchDocument,
  SearchSynonym,
}) {}

export default SearchModuleService;
