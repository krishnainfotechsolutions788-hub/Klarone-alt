import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../../lib/access";
import { bodyOf, handleRouteError } from "../../../../../../lib/api";
import { updateVariantRefurbProfile } from "../../../../../../lib/catalog-admin";

/** PATCH /admin/catalog/variants/:variantId/refurb-profile - edit variant refurb fields. */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const variantId = String(req.params.variantId);
    const result = await updateVariantRefurbProfile(req.scope, variantId, bodyOf(req));
    await writeAuditLog(req.scope, req, {
      actor,
      action: "catalog.variant_profile_updated",
      resourceType: "product_variant",
      resourceId: variantId,
      before: result.before,
      after: result.after,
    });
    res.status(200).json({ profile: result.after });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
