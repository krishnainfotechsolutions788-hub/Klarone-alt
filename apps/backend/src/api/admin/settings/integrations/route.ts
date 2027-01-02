import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../lib/api";
import { getPg } from "../../../../lib/pg";
import { loadAiConfig, setAiKillSwitch } from "../../../../lib/ai-store";
import { getIntegrationStatus } from "../../../../lib/settings-api";

/** GET /admin/settings/integrations — configured providers and runtime modes (no secrets). */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.status(200).json({ integrations: await getIntegrationStatus(req.scope) });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/**
 * PATCH /admin/settings/integrations — currently supports toggling the AI
 * kill switch. Secrets are managed via environment variables only.
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const body = bodyOf(req);
    let changed = false;
    if (body.ai_kill_switch !== undefined) {
      if (typeof body.ai_kill_switch !== "boolean") {
        throw new CheckoutError("VALIDATION_ERROR", "ai_kill_switch must be a boolean.", {
          field: "ai_kill_switch",
        });
      }
      const before = await loadAiConfig(getPg(req.scope));
      await setAiKillSwitch(getPg(req.scope), body.ai_kill_switch, actor.userId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.kill_switch_toggled",
        resourceType: "ai_config",
        resourceId: "kill_switch",
        before: { kill_switch: before.kill_switch },
        after: { kill_switch: body.ai_kill_switch },
      });
      changed = true;
    }
    if (!changed) {
      throw new CheckoutError("VALIDATION_ERROR", "Provide ai_kill_switch to update.");
    }
    res.status(200).json({ integrations: await getIntegrationStatus(req.scope) });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
