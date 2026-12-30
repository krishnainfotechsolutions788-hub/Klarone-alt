import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { AI_OUTCOME_EVENT_TYPES } from "@klarone/shared";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { recordAiOutcome } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";

/**
 * POST /store/ai/outcomes (internal)
 * Outcome attribution; unknown sessions are accepted and dropped so UX is
 * never blocked (`API_SPEC.md` §5.2).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-outcomes", limit: 240 })) return;
  try {
    const body = bodyOf(req);
    const sessionId = (stringField(body, "session_id") ?? "").trim();
    const eventType = (stringField(body, "event_type") ?? "").trim();
    if (!sessionId || !(AI_OUTCOME_EVENT_TYPES as readonly string[]).includes(eventType)) {
      sendError(req, res, "VALIDATION_ERROR", "session_id and a valid event_type are required.", {
        field: !sessionId ? "session_id" : "event_type",
      });
      return;
    }
    const metadata =
      body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
        ? (body.metadata as Record<string, unknown>)
        : {};
    await recordAiOutcome(getPg(req.scope), {
      session_id: sessionId,
      turn_id: stringField(body, "turn_id") ?? null,
      product_id: stringField(body, "product_id") ?? null,
      event_type: eventType,
      cart_id: stringField(body, "cart_id") ?? null,
      order_id: stringField(body, "order_id") ?? null,
      metadata,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(202).json({ accepted: true });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
