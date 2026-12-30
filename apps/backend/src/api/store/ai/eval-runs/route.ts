import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError, isRecord, sendError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { insertAiEvalRun } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";

/**
 * POST /store/ai/eval-runs (internal)
 * Persists an AI eval run summary + metrics (`AI_SPEC.md` 12.3) for the
 * offline eval runner. Called only by the runner with the internal key.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-eval-runs", limit: 60 })) return;
  try {
    const body = bodyOf(req);
    const metrics = isRecord(body.metrics) ? body.metrics : null;
    if (!metrics) {
      sendError(req, res, "VALIDATION_ERROR", "metrics object is required.", {
        field: "metrics",
      });
      return;
    }
    if (typeof body.passed !== "boolean") {
      sendError(req, res, "VALIDATION_ERROR", "passed boolean is required.", {
        field: "passed",
      });
      return;
    }
    const saved = await insertAiEvalRun(getPg(req.scope), {
      label: typeof body.label === "string" ? body.label : "",
      git_sha: typeof body.git_sha === "string" ? body.git_sha : "",
      prompt_version: typeof body.prompt_version === "string" ? body.prompt_version : "",
      model_id: typeof body.model_id === "string" ? body.model_id : "",
      dataset_version: typeof body.dataset_version === "string" ? body.dataset_version : "",
      metrics,
      passed: body.passed,
      started_at: typeof body.started_at === "string" ? body.started_at : null,
      finished_at: typeof body.finished_at === "string" ? body.finished_at : null,
      created_by: typeof body.created_by === "string" ? body.created_by : null,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(saved);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
