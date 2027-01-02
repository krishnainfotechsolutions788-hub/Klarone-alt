import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../../../lib/api";
import { runIdempotent } from "../../../../../../../lib/idempotency";
import { decideReturnRequest } from "../../../../../../../lib/ops";

/** POST /admin/orders/:id/return-requests/:requestId/decision - approve/reject. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_return_decision", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const requestId = String(req.params.requestId);
      const body = bodyOf(req);
      const decision = stringField(body, "decision") ?? "";
      const note =
        stringField(body, "note") ?? stringField(body, "reason") ?? null;
      const request = await decideReturnRequest(req.scope, {
        orderId,
        requestId,
        decision,
        note,
        actorUserId: actor.userId,
      });
      await writeAuditLog(req.scope, req, {
        actor,
        action: "order.return_request_decided",
        resourceType: "return_request",
        resourceId: requestId,
        before: { status: "requested", order_id: orderId },
        after: { status: decision, note: note ?? null },
      });
      return { status: 200, body: { request } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
