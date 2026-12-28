import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../../lib/api";
import { buildSessionStatus, getSessionById } from "../../../../../lib/checkout";

/**
 * GET /store/checkout/sessions/:id (internal)
 * Status polling for the pending-payment page and storefront confirmation flow.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  try {
    const id = String((req.params as Record<string, string>).id ?? "").trim();
    if (!id) {
      sendError(req, res, "VALIDATION_ERROR", "Checkout session id is required.");
      return;
    }
    const session = await getSessionById(req.scope, id);
    if (!session) {
      sendError(req, res, "NOT_FOUND", "Checkout session not found.");
      return;
    }
    const status = await buildSessionStatus(req.scope, session);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(status);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
