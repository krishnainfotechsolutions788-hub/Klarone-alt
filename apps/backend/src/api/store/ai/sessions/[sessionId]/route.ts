import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { getAiSessionContext } from "../../../../../lib/ai-store";
import { getPg } from "../../../../../lib/pg";

/**
 * GET /store/ai/sessions/:sessionId (internal)
 * Server-side conversation state for the orchestrator: latest constraints,
 * discovery flags and recent redacted turns. The client never supplies state.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-session-read", limit: 240 })) return;
  try {
    const sessionId = String(
      (req.params as Record<string, string>).sessionId ?? ""
    ).trim();
    if (!sessionId) {
      sendError(req, res, "VALIDATION_ERROR", "Session id is required.");
      return;
    }
    const full = String(req.query?.full ?? "") === "1";
    const context = await getAiSessionContext(getPg(req.scope), sessionId, {
      includeCandidates: full,
    });
    if (!context) {
      sendError(req, res, "NOT_FOUND", "AI session not found.");
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(context);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
