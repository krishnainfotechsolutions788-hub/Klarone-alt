import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { handleRouteError } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { requestEmailVerification, requireCustomerToken } from "../../../../../lib/account";

/**
 * POST /store/auth/verify-email/request (internal)
 * Sends a 24-hour signed verification link to the signed-in customer.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "verify-email-request", limit: 10 })) return;
  try {
    const { customerId } = await requireCustomerToken(req);
    const result = await requestEmailVerification(req.scope, customerId);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
