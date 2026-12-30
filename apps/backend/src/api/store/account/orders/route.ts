import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { listAccountOrders, requireCustomerToken } from "../../../../lib/account";

/**
 * GET /store/account/orders (internal)
 * Order history for the authenticated customer (`API_SPEC.md` §5.3, §6).
 * Ownership is enforced by the customer's JWT actor id.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "account-orders", limit: 120 })) return;
  try {
    const { customerId } = await requireCustomerToken(req);
    const rawLimit = Number(req.query?.limit ?? 50);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 50;
    const orders = await listAccountOrders(req.scope, customerId, limit);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ orders });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
