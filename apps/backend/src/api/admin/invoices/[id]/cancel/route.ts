import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import { cancelInvoiceById } from "../../../../../lib/invoice";

/**
 * POST /admin/invoices/:id/cancel - mark an issued invoice cancelled
 * (the invoice number stays consumed in the sequence).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "invoice_cancel", async () => {
      const actor = adminActorOf(req)!;
      const invoiceId = String(req.params.id);
      const body = bodyOf(req);
      const reason = (stringField(body, "reason") ?? "").trim().slice(0, 500) || null;
      const result = await cancelInvoiceById(req.scope, invoiceId);
      if (result.changed) {
        await writeAuditLog(req.scope, req, {
          actor,
          action: "invoice.cancelled",
          resourceType: "invoice",
          resourceId: invoiceId,
          before: { status: "issued" },
          after: { status: "cancelled", reason },
        });
      }
      return {
        status: 200,
        body: {
          invoice: result.invoice,
          cancelled: result.changed,
          already_cancelled: !result.changed,
        },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
