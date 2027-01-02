import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { getAiMetrics, parseAiDateRange } from "../../../../lib/ai-admin";

/** GET /admin/ai/metrics?from=&to= - aggregate AI metrics (Developer + Analyst). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const range = parseAiDateRange(query.from, query.to, 30);
    const metrics = await getAiMetrics(req.scope, range);
    res.status(200).json(metrics);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
