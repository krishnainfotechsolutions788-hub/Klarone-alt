import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getAiSessionDetail } from "../../../../../lib/ai-admin";

/** GET /admin/ai/sessions/:id - redacted session detail (turns, candidates, outcomes). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const detail = await getAiSessionDetail(req.scope, String(req.params.id));
    if (!detail) throw new CheckoutError("NOT_FOUND", "AI session not found.");
    res.status(200).json(detail);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
