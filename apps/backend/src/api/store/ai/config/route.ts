import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { AiConfig } from "@klarone/shared";
import { requireInternalKey } from "../../../../lib/internal-key";
import { handleRouteError } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { loadAiConfig } from "../../../../lib/ai-store";
import { getPg } from "../../../../lib/pg";

/**
 * GET /store/ai/config (internal)
 * Runtime config for the storefront orchestrator (`API_SPEC.md` §5.2).
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "ai-config", limit: 300 })) return;
  try {
    const loaded = await loadAiConfig(getPg(req.scope));
    const body: AiConfig = {
      kill_switch: loaded.kill_switch,
      primary_model: loaded.primary_model,
      fallback_model: loaded.fallback_model,
      prompt_version: loaded.prompt_version,
      daily_token_cap: loaded.daily_token_cap,
      daily_cost_cap_usd_micros: loaded.daily_cost_cap_usd_micros,
      candidate_pool_limit: loaded.candidate_pool_limit,
      top_n: loaded.top_n,
    };
    res.setHeader("Cache-Control", "private, max-age=5");
    res.status(200).json(body);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
