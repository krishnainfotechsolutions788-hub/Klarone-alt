import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { listOrderQueue } from "../../../../lib/ops";

/** GET /admin/orders/queue?status=&limit=&offset= - operational order queues. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const result = await listOrderQueue(req.scope, {
      status: String(query.status ?? ""),
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json({
      status: result.status,
      count: result.count,
      orders: result.queue,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
