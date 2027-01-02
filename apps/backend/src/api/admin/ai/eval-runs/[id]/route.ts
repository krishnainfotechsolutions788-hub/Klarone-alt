import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import { getEvalRun } from "../../../../../lib/ai-admin";

/** GET /admin/ai/eval-runs/:id - single eval run with metrics. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const run = await getEvalRun(req.scope, String(req.params.id));
    if (!run) throw new CheckoutError("NOT_FOUND", "Eval run not found.");
    res.status(200).json({ run });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
