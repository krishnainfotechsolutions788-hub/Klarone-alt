import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { getAccountOrder, requireCustomerToken } from "../../../../../lib/account";

/**
 * GET /store/account/orders/:orderId (internal)
 * One order for the authenticated customer with request status + allowed actions.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "account-order", limit: 120 })) return;
  try {
    const orderId = String((req.params as Record<string, string>).orderId ?? "").trim();
    if (!orderId) {
      sendError(req, res, "VALIDATION_ERROR", "Order id is required.");
      return;
    }
    const { customerId } = await requireCustomerToken(req);
    const order = await getAccountOrder(req.scope, customerId, orderId);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(order);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
