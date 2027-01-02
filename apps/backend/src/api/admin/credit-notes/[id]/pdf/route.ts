import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { CheckoutError, handleRouteError } from "../../../../../lib/api";
import {
  getCreditNoteSignedUrlById,
  serializeCreditNote,
} from "../../../../../lib/credit-notes";

/** GET /admin/credit-notes/:id/pdf - short-lived signed credit note PDF URL. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const creditNoteId = String(req.params.id);
    const result = await getCreditNoteSignedUrlById(req.scope, creditNoteId);
    if (!result) throw new CheckoutError("NOT_FOUND", "Credit note not found.");
    res.status(200).json({
      credit_note: serializeCreditNote(result.credit_note),
      url: result.url,
      expires_at: result.expires_at,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
