import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { resolveOrderAccess } from "../../../../../lib/account";
import { getInvoiceSignedUrl } from "../../../../../lib/invoice";

/**
 * GET /store/orders/:orderId/invoice
 * Customer-authenticated or guest lookup token (`API_SPEC.md` §5.3).
 * Returns a short-lived signed R2 URL for the issued GST invoice PDF.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "order-invoice", limit: 60 })) return;
  try {
    const orderId = String((req.params as Record<string, string>).orderId ?? "").trim();
    if (!orderId) {
      sendError(req, res, "VALIDATION_ERROR", "Order id is required.");
      return;
    }
    await resolveOrderAccess(req.scope, req, orderId);
    const link = await getInvoiceSignedUrl(req.scope, orderId, 900);
    if (!link) {
      sendError(
        req,
        res,
        "NOT_FOUND",
        "Your GST invoice isn't available yet. It will appear here as soon as it is issued."
      );
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(link);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
