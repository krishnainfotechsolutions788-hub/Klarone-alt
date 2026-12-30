import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../../../lib/api";
import { enforceRateLimit } from "../../../../../../lib/rate-limit";
import { logAiTurn } from "../../../../../../lib/ai-store";
import { getPg } from "../../../../../../lib/pg";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((entry) => String(entry)).filter(Boolean)
    : [];
}

function asInt(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : fallback;
}

/**
 * POST /store/ai/sessions/:sessionId/turns (internal)
 * Logs a completed turn; idempotent on `turn_id` (`API_SPEC.md` §5.2).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-turns", limit: 180 })) return;
  try {
    const sessionId = String(
      (req.params as Record<string, string>).sessionId ?? ""
    ).trim();
    if (!sessionId) {
      sendError(req, res, "VALIDATION_ERROR", "Session id is required.");
      return;
    }
    const body = bodyOf(req);
    const userMessage = stringField(body, "user_message_redacted") ?? "";
    const assistantMessage = stringField(body, "assistant_message_redacted") ?? "";
    if (userMessage.length > 3000 || assistantMessage.length > 6000) {
      sendError(req, res, "VALIDATION_ERROR", "Logged message is too long.", {
        field: "assistant_message_redacted",
      });
      return;
    }
    const candidates = Array.isArray(body.candidates) ? body.candidates : [];
    const rawTurnId = stringField(body, "turn_id");
    const result = await logAiTurn(getPg(req.scope), sessionId, {
      turn_id: rawTurnId,
      turn_index: body.turn_index === undefined ? null : asInt(body.turn_index, 0),
      user_message_redacted: userMessage,
      assistant_message_redacted: assistantMessage,
      extracted_constraints: asRecord(body.extracted_constraints),
      filters_applied: asRecord(body.filters_applied),
      candidate_count: asInt(body.candidate_count, 0),
      candidates,
      top_product_ids: asStringArray(body.top_product_ids),
      prompt_version: stringField(body, "prompt_version") ?? "v1",
      model_id: stringField(body, "model_id") ?? "",
      fallback_level: asInt(body.fallback_level, 0),
      latency_ms: asInt(body.latency_ms, 0),
      first_token_ms:
        body.first_token_ms === null || body.first_token_ms === undefined
          ? null
          : asInt(body.first_token_ms, 0),
      tokens_in: asInt(body.tokens_in, 0),
      tokens_out: asInt(body.tokens_out, 0),
      estimated_cost_usd_micros: asInt(body.estimated_cost_usd_micros, 0),
      error_code: stringField(body, "error_code") ?? null,
      guardrail_flags: asStringArray(body.guardrail_flags),
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(result);
  } catch (error) {
    if (error instanceof Error && /session not found/i.test(error.message)) {
      sendError(req, res, "NOT_FOUND", "AI session not found.");
      return;
    }
    handleRouteError(req, res, error);
  }
}
