import { MedusaService } from "@medusajs/framework/utils"

/**
 * Search module (`DATABASE_SCHEMA.md` §5.2).
 * Empty in Phase 1. Models and migrations for `search_document`,
 * `search_synonym`, and `search_log` land in Phase 3.
 */
class SearchModuleService extends MedusaService({}) {}

export default SearchModuleService
