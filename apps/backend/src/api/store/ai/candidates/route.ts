import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { runAiCandidates } from "../../../../lib/ai-candidates";

/**
 * POST /store/ai/candidates (internal)
 * Deterministic in-stock candidate retrieval (`API_SPEC.md` §5.2, `AI_SPEC.md` §6).
 * No LLM calls happen here.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-candidates", limit: 180 })) return;
  try {
    const body = bodyOf(req);
    const constraints =
      body.constraints && typeof body.constraints === "object" ? body.constraints : {};
    const rawLimit = Number(body.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : undefined;
    const queryText =
      typeof body.query_text === "string" ? body.query_text.slice(0, 1000) : undefined;
    const result = await runAiCandidates(req.scope, constraints, { limit, queryText });
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
