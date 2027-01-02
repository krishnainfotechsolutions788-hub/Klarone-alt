import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { listEvalRuns } from "../../../../lib/ai-admin";

/** GET /admin/ai/eval-runs?limit=&offset= - eval run history + metrics. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const result = await listEvalRuns(req.scope, {
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
