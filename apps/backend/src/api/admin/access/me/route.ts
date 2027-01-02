import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { accessMePayload, adminActorOf } from "../../../../lib/access";
import { sendError } from "../../../../lib/api";

/** GET /admin/access/me — effective permissions for the signed-in staff user. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const actor = adminActorOf(req);
  if (!actor) {
    sendError(req, res, "UNAUTHORIZED", "Authentication required.");
    return;
  }
  res.status(200).json(accessMePayload(actor));
}

export const AUTHENTICATE = false;
