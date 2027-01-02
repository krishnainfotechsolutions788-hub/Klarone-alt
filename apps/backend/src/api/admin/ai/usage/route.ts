import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { getAiUsage, parseAiDateRange } from "../../../../lib/ai-admin";

/** GET /admin/ai/usage?from=&to= - daily AI usage/cost rows (`ai_usage_daily`). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const range = parseAiDateRange(query.from, query.to, 30);
    const usage = await getAiUsage(req.scope, range);
    res.status(200).json(usage);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
