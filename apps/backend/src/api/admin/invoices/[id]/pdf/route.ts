import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getInvoiceSignedUrlById } from "../../../../../lib/invoice";

/** GET /admin/invoices/:id/pdf - short-lived signed PDF URL. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const invoiceId = String(req.params.id);
    const result = await getInvoiceSignedUrlById(req.scope, invoiceId);
    if (!result) throw new CheckoutError("NOT_FOUND", "Invoice not found.");
    res.status(200).json({
      invoice_id: result.invoice.id,
      invoice_number: result.invoice.invoice_number,
      status: result.invoice.status,
      url: result.url,
      expires_at: result.expires_at,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
