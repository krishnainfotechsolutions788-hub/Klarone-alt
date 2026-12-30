import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { AI_ENTRY_POINTS } from "@klarone/shared";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { createAiSession } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";

/**
 * POST /store/ai/sessions (internal)
 * Creates an AI session; `anon_user_id` is hashed before storage (`API_SPEC.md` §5.2).
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-sessions", limit: 120 })) return;
  try {
    const body = bodyOf(req);
    const anonUserId = (stringField(body, "anon_user_id") ?? "").trim();
    if (anonUserId.length < 4 || anonUserId.length > 200) {
      sendError(req, res, "VALIDATION_ERROR", "anon_user_id is required.", {
        field: "anon_user_id",
      });
      return;
    }
    const rawEntry = (stringField(body, "entry_point") ?? "direct").trim();
    const entryPoint = (AI_ENTRY_POINTS as readonly string[]).includes(rawEntry)
      ? rawEntry
      : "direct";
    const result = await createAiSession(getPg(req.scope), {
      anon_user_id: anonUserId,
      entry_point: entryPoint,
      prompt_version: stringField(body, "prompt_version"),
      primary_model: stringField(body, "primary_model"),
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(201).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
