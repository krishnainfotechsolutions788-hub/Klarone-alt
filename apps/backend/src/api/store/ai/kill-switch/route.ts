import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { setAiKillSwitch } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";

/**
 * POST /store/ai/kill-switch (internal)
 * Sets `ai_config.kill_switch` for the offline eval runner's fallback-only
 * mode (and later the admin AI controls). Storefront config cache TTL is 5s,
 * so callers should wait briefly before sending traffic.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-kill-switch", limit: 60 })) return;
  try {
    const body = bodyOf(req);
    if (typeof body.kill_switch !== "boolean") {
      sendError(req, res, "VALIDATION_ERROR", "kill_switch boolean is required.", {
        field: "kill_switch",
      });
      return;
    }
    const updatedBy =
      typeof body.updated_by === "string" && body.updated_by.trim()
        ? body.updated_by.trim()
        : "eval-runner";
    const result = await setAiKillSwitch(getPg(req.scope), body.kill_switch, updatedBy);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
