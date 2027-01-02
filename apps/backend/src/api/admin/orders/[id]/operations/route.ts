import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../../lib/api";
import { getOrderOperationsDetail } from "../../../../../lib/ops";

/** GET /admin/orders/:id/operations - full order operations detail. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const detail = await getOrderOperationsDetail(req.scope, String(req.params.id));
    res.status(200).json(detail);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
