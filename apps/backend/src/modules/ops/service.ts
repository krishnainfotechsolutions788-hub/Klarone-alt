import { MedusaService } from "@medusajs/framework/utils";
import {
  OrderTaxDetails,
  OrderOperations,
  CodRemittance,
  CodRemittanceOrder,
  DocumentSequence,
  Invoice,
  CreditNote,
  CheckoutSession,
  NotificationLog,
} from "./models";

/**
 * Orders/COD/invoicing module (`DATABASE_SCHEMA.md` §5.5).
 * Models for order tax details, COD operations, remittances, invoices, credit notes.
 */
class OpsModuleService extends MedusaService({
  OrderTaxDetails,
  OrderOperations,
  CodRemittance,
  CodRemittanceOrder,
  DocumentSequence,
  Invoice,
  CreditNote,
  CheckoutSession,
  NotificationLog,
}) {}

export default OpsModuleService;