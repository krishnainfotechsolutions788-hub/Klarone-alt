import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import { createEvalCase, listEvalCases } from "../../../../lib/ai-admin";

/** GET /admin/ai/eval-cases?status=&tag=&dataset_version=&limit=&offset= */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const query = req.query as Record<string, unknown>;
    const str = (key: string) =>
      typeof query[key] === "string" && String(query[key]).trim()
        ? String(query[key])
        : undefined;
    const result = await listEvalCases(req.scope, {
      status: str("status"),
      tag: str("tag"),
      dataset_version: str("dataset_version"),
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
      offset: query.offset !== undefined ? Number(query.offset) : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** POST /admin/ai/eval-cases - create a case manually or from a turn (`{ turn_id }`). */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "ai_eval_case_create", async () => {
      const actor = adminActorOf(req)!;
      const created = await createEvalCase(req.scope, bodyOf(req), actor.userId);
      await writeAuditLog(req.scope, req, {
        actor,
        action: "ai.eval_case_created",
        resourceType: "ai_eval_case",
        resourceId: created.id,
        after: {
          query: created.query.slice(0, 200),
          status: created.status,
          tags: created.tags,
          source_turn_id: created.source_turn_id,
        },
      });
      return { status: 201, body: { case: created } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
