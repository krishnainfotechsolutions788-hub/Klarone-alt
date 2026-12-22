import { MedusaService } from "@medusajs/framework/utils"

/**
 * AI module (`DATABASE_SCHEMA.md` §5.3).
 * Empty in Phase 1. Models and migrations for sessions, turns, feedback,
 * outcomes, prompt versions, config, and usage land in Phase 5.
 */
class AiModuleService extends MedusaService({}) {}

export default AiModuleService
