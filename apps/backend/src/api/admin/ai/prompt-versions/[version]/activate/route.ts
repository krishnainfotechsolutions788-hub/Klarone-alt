import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { handleRouteError } from "../../../../../../lib/api";
import { runIdempotent } from "../../../../../../lib/idempotency";
import { activatePromptVersion } from "../../../../../../lib/ai-admin";

/** POST /admin/ai/prompt-versions/:version/activate - make one prompt active. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "ai_prompt_version_activate", async () => {
      const actor = adminActorOf(req)!;
      const version = String(req.params.version);
      const result = await activatePromptVersion(req.scope, version, actor.userId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.prompt_version_activated",
        resourceType: "ai_prompt_version",
        resourceId: version,
        before: { active_prompt_version: result.before.active_prompt_version },
        after: { active_prompt_version: result.after.active_prompt_version },
      });
      return {
        status: 200,
        body: { prompt_version: result.prompt, config: result.after },
      };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
