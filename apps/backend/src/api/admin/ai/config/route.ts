import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../lib/api";
import { getAiAdminConfig, updateAiAdminConfig } from "../../../../lib/ai-admin";

/** GET /admin/ai/config - current runtime AI configuration. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const config = await getAiAdminConfig(req.scope);
    res.status(200).json({ config });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/**
 * PATCH /admin/ai/config - update kill switch, models, caps, top_n and active
 * prompt version. Kill switch / model changes require `confirm: true`.
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const result = await updateAiAdminConfig(req.scope, bodyOf(req), actor.userId);
    const { before, after } = result;
    if (result.kill_switch_changed) {
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.kill_switch_toggled",
        resourceType: "ai_config",
        resourceId: "kill_switch",
        before: { kill_switch: before.kill_switch },
        after: { kill_switch: after.kill_switch },
      });
    }
    if (result.model_changed) {
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.model_changed",
        resourceType: "ai_config",
        resourceId: "models",
        before: { primary_model: before.primary_model, fallback_model: before.fallback_model },
        after: { primary_model: after.primary_model, fallback_model: after.fallback_model },
      });
    }
    const changedKeys: string[] = [];
    for (const key of Object.keys(after) as Array<keyof typeof after>) {
      if (before[key] !== after[key]) changedKeys.push(String(key));
    }
    if (changedKeys.length > 0) {
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.config_updated",
        resourceType: "ai_config",
        resourceId: "config",
        before,
        after: { ...after, changed_keys: changedKeys },
      });
    }
    res.status(200).json({ config: after });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
