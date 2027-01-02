import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { getFunnelInsights, parseInsightsRange } from "../../../../lib/insights";

/** GET /admin/insights/funnel?from=&to= - view/search/AI -> PDP -> cart -> checkout -> purchase. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const range = parseInsightsRange(query.from, query.to, 30);
    const result = await getFunnelInsights(req.scope, range);
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
