import { MedusaService } from "@medusajs/framework/utils"

/**
 * Platform/integration module (`DATABASE_SCHEMA.md` §5.6).
 * Empty in Phase 1. Models and migrations for webhook events, import jobs,
 * and document sequences land as those integrations are built.
 */
class PlatformModuleService extends MedusaService({}) {}

export default PlatformModuleService
