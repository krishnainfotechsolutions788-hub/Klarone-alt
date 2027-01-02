import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError } from "../../../../lib/api";
import { listAiSessions } from "../../../../lib/ai-admin";

/** GET /admin/ai/sessions - Developer session explorer (filters + pagination). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const str = (key: string) =>
      typeof query[key] === "string" && String(query[key]).trim()
        ? String(query[key])
        : undefined;
    const result = await listAiSessions(req.scope, {
      outcome: str("outcome"),
      feedback: str("feedback"),
      fallback_used: str("fallback_used"),
      entry_point: str("entry_point"),
      model_id: str("model_id"),
      prompt_version: str("prompt_version"),
      from: str("from"),
      to: str("to"),
      q: str("q"),
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
