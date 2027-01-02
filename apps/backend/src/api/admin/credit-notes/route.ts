import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../lib/api";
import { listCreditNotes, serializeCreditNote } from "../../../lib/credit-notes";

/** GET /admin/credit-notes?order_id=&invoice_id=&limit= - list credit notes. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const rows = await listCreditNotes(req.scope, {
      orderId: typeof query.order_id === "string" && query.order_id ? query.order_id : undefined,
      invoiceId:
        typeof query.invoice_id === "string" && query.invoice_id ? query.invoice_id : undefined,
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
    });
    const creditNotes = rows.map(serializeCreditNote);
    res.status(200).json({ credit_notes: creditNotes, count: creditNotes.length });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
