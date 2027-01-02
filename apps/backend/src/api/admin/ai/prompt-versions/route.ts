import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import { createPromptVersion, listPromptVersions } from "../../../../lib/ai-admin";

/** GET /admin/ai/prompt-versions - versioned prompt snapshots. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const versions = await listPromptVersions(req.scope);
    res.status(200).json({ prompt_versions: versions, count: versions.length });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** POST /admin/ai/prompt-versions - create a new (inactive) prompt version. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "ai_prompt_version_create", async () => {
      const actor = adminActorOf(req)!;
      const prompt = await createPromptVersion(req.scope, bodyOf(req), actor.userId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.prompt_version_created",
        resourceType: "ai_prompt_version",
        resourceId: prompt.version,
        after: {
          version: prompt.version,
          label: prompt.label,
          is_active: prompt.is_active,
        },
      });
      return { status: 201, body: { prompt_version: prompt } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
