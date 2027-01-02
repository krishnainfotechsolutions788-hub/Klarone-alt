import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { addOrderNote } from "../../../../../lib/ops";

/** POST /admin/orders/:id/notes - append an internal note. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const orderId = String(req.params.id);
    const body = bodyOf(req);
    const note = stringField(body, "note") ?? stringField(body, "text") ?? "";
    const result = await addOrderNote(req.scope, orderId, note, actor.userId);
    await writeAuditLog(req.scope, req, {
      actor,
      action: "order.note_added",
      resourceType: "order",
      resourceId: orderId,
      after: { note: note.trim().slice(0, 500) },
    });
    res.status(201).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
