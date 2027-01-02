import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { getCodInsights, parseInsightsRange } from "../../../../lib/insights";

/** GET /admin/insights/cod?from=&to= - COD share, RTO rate, remittance status. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const range = parseInsightsRange(query.from, query.to, 30);
    const result = await getCodInsights(req.scope, range);
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
