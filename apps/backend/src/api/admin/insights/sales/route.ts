import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { getSalesInsights, parseInsightsRange } from "../../../../lib/insights";

/** GET /admin/insights/sales?from=&to= - orders, revenue split, AOV (aggregate only). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const range = parseInsightsRange(query.from, query.to, 30);
    const result = await getSalesInsights(req.scope, range);
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
