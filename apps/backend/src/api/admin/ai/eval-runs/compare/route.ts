import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../../lib/api";
import { compareEvalRuns } from "../../../../../lib/ai-admin";

/** GET /admin/ai/eval-runs/compare?ids=a,b - side-by-side eval run comparison. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const ids = typeof query.ids === "string" ? query.ids : String(query.ids ?? "");
    const result = await compareEvalRuns(req.scope, ids);
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
