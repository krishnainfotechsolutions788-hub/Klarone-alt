import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { AI_FEEDBACK_REASON_CODES } from "@klarone/shared";
import { requireInternalKey } from "../../../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../../../lib/api";
import { enforceRateLimit } from "../../../../../../lib/rate-limit";
import { recordAiFeedback } from "../../../../../../lib/ai-store";
import { getPg } from "../../../../../../lib/pg";

/**
 * POST /store/ai/sessions/:sessionId/feedback (internal)
 * Explicit thumbs up/down feedback (`API_SPEC.md` §5.2).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-feedback", limit: 120 })) return;
  try {
    const sessionId = String(
      (req.params as Record<string, string>).sessionId ?? ""
    ).trim();
    if (!sessionId) {
      sendError(req, res, "VALIDATION_ERROR", "Session id is required.");
      return;
    }
    const body = bodyOf(req);
    const rating = stringField(body, "rating");
    if (rating !== "up" && rating !== "down") {
      sendError(req, res, "VALIDATION_ERROR", "rating must be 'up' or 'down'.", {
        field: "rating",
      });
      return;
    }
    const allowedReasons = new Set<string>(AI_FEEDBACK_REASON_CODES);
    const reasonCodes = Array.isArray(body.reason_codes)
      ? (body.reason_codes as unknown[])
          .map((entry) => String(entry))
          .filter((entry) => allowedReasons.has(entry))
          .slice(0, 4)
      : [];
    const comment = stringField(body, "comment") ?? null;
    if (comment && comment.length > 500) {
      sendError(req, res, "VALIDATION_ERROR", "Comment is too long.", { field: "comment" });
      return;
    }
    const result = await recordAiFeedback(getPg(req.scope), sessionId, {
      turn_id: stringField(body, "turn_id") ?? null,
      product_id: stringField(body, "product_id") ?? null,
      rating,
      reason_codes: reasonCodes,
      comment,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(result);
  } catch (error) {
    if ((error as any)?.type === "not_found") {
      sendError(req, res, "NOT_FOUND", "AI session not found.");
      return;
    }
    handleRouteError(req, res, error);
  }
}
