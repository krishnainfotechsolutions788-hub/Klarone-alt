import { MedusaService } from "@medusajs/framework/utils"

/**
 * Access module (`DATABASE_SCHEMA.md` §5.4).
 * Empty in Phase 1. Models and migrations for staff profiles, roles,
 * permissions, invites, and the audit log land in Phase 7.
 */
class AccessModuleService extends MedusaService({}) {}

export default AccessModuleService
