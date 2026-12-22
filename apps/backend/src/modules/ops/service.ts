import { MedusaService } from "@medusajs/framework/utils"

/**
 * Orders/COD/invoicing module (`DATABASE_SCHEMA.md` §5.5).
 * Empty in Phase 1. Models and migrations for invoices, credit notes,
 * COD remittances, returns, shipment events, and order operations land in
 * Phases 4 and 7.
 */
class OpsModuleService extends MedusaService({}) {}

export default OpsModuleService
