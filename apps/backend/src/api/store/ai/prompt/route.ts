import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { loadPromptVersion } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";
import { AI_PROMPT_V1 } from "../../../../lib/ai-prompt";

/**
 * GET /store/ai/prompt (internal)
 * Active (or requested) prompt version + model parameters for the orchestrator.
 * Falls back to the bundled v1 prompt when the table has not been seeded yet.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-prompt", limit: 240 })) return;
  try {
    const versionParam = req.query?.version;
    const version = typeof versionParam === "string" && versionParam.trim() ? versionParam.trim() : null;
    const prompt = (await loadPromptVersion(getPg(req.scope), version)) ?? AI_PROMPT_V1;
    if (!prompt) {
      sendError(req, res, "NOT_FOUND", "Prompt version not found.");
      return;
    }
    res.setHeader("Cache-Control", "private, max-age=60");
    res.status(200).json(prompt);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
