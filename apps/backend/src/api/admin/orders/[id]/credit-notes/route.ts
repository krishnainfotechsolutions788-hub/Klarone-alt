import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError, stringField } from "../../../../../lib/api";
import {
  issueCreditNoteForOrder,
  serializeCreditNote,
} from "../../../../../lib/credit-notes";
import { runIdempotent } from "../../../../../lib/idempotency";

/** POST /admin/orders/:id/credit-notes - issue a GST credit note linked to refund/invoice. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "order_credit_note_create", async () => {
      const actor = adminActorOf(req)!;
      const orderId = String(req.params.id);
      const body = bodyOf(req);
      const reason = stringField(body, "reason") ?? "";
      const refundId = stringField(body, "refund_id") ?? null;
      let amountPaise: number | null | undefined = undefined;
      if (body.amount_paise !== undefined && body.amount_paise !== null) {
        const parsed = Number(body.amount_paise);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          throw new CheckoutError("VALIDATION_ERROR", "amount_paise must be a positive integer.", {
            field: "amount_paise",
          });
        }
        amountPaise = Math.round(parsed);
      }
      const note = await issueCreditNoteForOrder(req.scope, {
        orderId,
        refundId,
        reason,
        amountPaise,
        actorUserId: actor.userId,
      });
      await writeAuditLog(req.scope, req, {
        actor,
        action: "credit_note.issued",
        resourceType: "credit_note",
        resourceId: note.id,
        after: {
          order_id: orderId,
          credit_note_number: note.credit_note_number,
          invoice_id: note.invoice_id,
          refund_id: note.refund_id,
          total_paise: Number(note.total_paise),
          reason,
        },
      });
      return { status: 201, body: { credit_note: serializeCreditNote(note) } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
