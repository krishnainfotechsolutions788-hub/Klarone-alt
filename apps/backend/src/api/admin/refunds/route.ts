import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../lib/api";
import { listRefundDetails } from "../../../lib/refunds";

/** GET /admin/refunds?status=&order_id=&limit=&offset= - list refunds. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const result = await listRefundDetails(req.scope, {
      status: typeof query.status === "string" && query.status ? query.status : undefined,
      orderId: typeof query.order_id === "string" && query.order_id ? query.order_id : undefined,
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
