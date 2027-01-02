import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../lib/api";
import {
  normalizePolicySettings,
  resolvePolicySettings,
  writePlatformSetting,
} from "../../../../lib/settings";

/** GET /admin/settings/policies — storefront policy text + returns window. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.status(200).json({ policies: resolvePolicySettings() });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** PATCH /admin/settings/policies — update policy copy / returns window. */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const before = resolvePolicySettings();
    const next = normalizePolicySettings(before, bodyOf(req));
    if (typeof next === "string") {
      throw new CheckoutError("VALIDATION_ERROR", next, { field: "policies" });
    }
    await writePlatformSetting(
      req.scope,
      "policies",
      next as unknown as Record<string, unknown>,
      actor.userId
    );
    await writeAuditLog(req.scope, req, {
      actor,
      action: "settings.policies_updated",
      resourceType: "platform_setting",
      resourceId: "policies",
      before,
      after: next,
    });
    res.status(200).json({ policies: next });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
