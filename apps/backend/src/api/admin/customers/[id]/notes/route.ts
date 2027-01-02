import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import { addCustomerNote } from "../../../../../lib/ops";

/** POST /admin/customers/:id/notes - append an internal customer note. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const customerId = String(req.params.id);
    const body = bodyOf(req);
    const note = stringField(body, "note") ?? stringField(body, "text") ?? "";
    const result = await addCustomerNote(req.scope, customerId, note, actor.userId);
    await writeAuditLog(req.scope, req, {
      actor,
      action: "customer.note_added",
      resourceType: "customer",
      resourceId: customerId,
      after: { note: note.trim().slice(0, 500) },
    });
    res.status(201).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
