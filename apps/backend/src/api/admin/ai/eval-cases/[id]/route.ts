import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../../lib/api";
import { updateEvalCase } from "../../../../../lib/ai-admin";

/** PATCH /admin/ai/eval-cases/:id - update status, tags and expectations. */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const id = String(req.params.id);
    const result = await updateEvalCase(req.scope, id, bodyOf(req));
    await writeAuditLog(req.scope, req, {
      actor,
      action: "ai.eval_case_updated",
      resourceType: "ai_eval_case",
      resourceId: id,
      before: result.before,
      after: result.after,
    });
    res.status(200).json({ case: result.after });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
