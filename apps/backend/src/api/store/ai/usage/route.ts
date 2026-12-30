import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { handleRouteError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { getUsageToday } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";

/**
 * GET /store/ai/usage (internal)
 * Today's IST usage totals for the orchestrator's daily token/cost caps.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-usage", limit: 300 })) return;
  try {
    const usage = await getUsageToday(getPg(req.scope));
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(usage);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
