import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import {
  issueInvoiceForOrder,
  findInvoiceRowByOrderId,
} from "../../../../../lib/invoice";
import { getOrderOpsRecord, isOrderCanceled, requireAdminOrder } from "../../../../../lib/ops";

/**
 * POST /admin/orders/:id/invoice - generate the GST invoice if missing;
 * idempotent (returns the existing invoice when already issued).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_invoice_generate", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const order = await requireAdminOrder(req.scope, orderId);
      if (isOrderCanceled(order)) {
        throw new CheckoutError("CONFLICT", "Cancelled orders cannot be invoiced.", {
          reason: "order_cancelled",
        });
      }
      const existing = await findInvoiceRowByOrderId(req.scope, orderId);
      if (existing) {
        if (existing.status !== "issued") {
          throw new CheckoutError("CONFLICT", "This order's invoice has been cancelled.", {
            reason: "invoice_cancelled",
            invoice_id: existing.id,
            status: existing.status,
          });
        }
        return { status: 200, body: { invoice: existing, created: false } };
      }
      const ops = await getOrderOpsRecord(req.scope, orderId);
      if (ops?.payment_method === "cod" && ops.cod_status === "pending_confirmation") {
        throw new CheckoutError(
          "CONFLICT",
          "Confirm the COD order first; the invoice is issued on confirmation.",
          { reason: "cod_not_confirmed" }
        );
      }
      let result;
      try {
        result = await issueInvoiceForOrder(req.scope, orderId, { trigger: "admin_manual" });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (
          message === "SELLER_CONFIG_MISSING" ||
          message.startsWith("GST_MARGIN_SCHEME_NOT_CONFIGURED") ||
          message === "INVOICE_SEQUENCE_MISSING"
        ) {
          throw new CheckoutError("UNPROCESSABLE", "Invoice configuration is incomplete.", {
            reason: message.split(":")[0],
          });
        }
        throw error;
      }
      if (result.status === "issued") {
        await writeAuditLog(req.scope, req, {
          actor,
          action: "invoice.generated",
          resourceType: "invoice",
          resourceId: result.invoice.id,
          after: {
            order_id: orderId,
            invoice_number: result.invoice.invoice_number,
            total_paise: Number(result.invoice.total_paise),
          },
        });
      }
      return {
        status: result.status === "issued" ? 201 : 200,
        body: { invoice: result.invoice, created: result.status === "issued" },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
