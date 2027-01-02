import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import { exportEvalCases } from "../../../../../lib/ai-admin";

/** POST /admin/ai/eval-cases/export - export approved cases as JSONL (dataset version). */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "ai_eval_cases_export", async () => {
      const actor = adminActorOf(req)!;
      const result = await exportEvalCases(req.scope, bodyOf(req), actor.userId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.eval_cases_exported",
        resourceType: "ai_eval_case",
        resourceId: result.dataset_version,
        after: {
          dataset_version: result.dataset_version,
          count: result.count,
          object_key: result.object_key,
          stored: result.stored,
        },
      });
      return { status: 200, body: result };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
