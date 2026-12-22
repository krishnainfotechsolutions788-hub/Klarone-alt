import { MedusaService } from "@medusajs/framework/utils"

/**
 * Refurb catalog module (`DATABASE_SCHEMA.md` §5.1).
 * Empty in Phase 1. Models and migrations for `refurb_grade`,
 * `refurb_product_profile`, and `refurb_variant_profile` land in Phase 2.
 */
class RefurbModuleService extends MedusaService({}) {}

export default RefurbModuleService
