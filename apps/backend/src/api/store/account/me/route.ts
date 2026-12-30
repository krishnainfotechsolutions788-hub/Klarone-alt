import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { handleRouteError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { getAccountProfileRow, requireCustomerToken } from "../../../../lib/account";

/**
 * GET /store/account/me (internal)
 * Customer profile for the account area, including email verification state
 * stored on customer metadata (stateless signed link; see lib/account.ts).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "account-me", limit: 120 })) return;
  try {
    const { customerId } = await requireCustomerToken(req);
    const customer = await getAccountProfileRow(req.scope, customerId);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ customer });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
