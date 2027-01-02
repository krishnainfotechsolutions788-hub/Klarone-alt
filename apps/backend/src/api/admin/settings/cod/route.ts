import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../lib/api";
import {
  normalizeCodSettings,
  resolveCodSettings,
  writePlatformSetting,
} from "../../../../lib/settings";

/** GET /admin/settings/cod — COD fee, cap and confirmation SLA. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.status(200).json({ cod: resolveCodSettings() });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** PATCH /admin/settings/cod — update COD fee/cap/SLA (takes effect immediately). */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const before = resolveCodSettings();
    const next = normalizeCodSettings(before, bodyOf(req));
    if (typeof next === "string") {
      throw new CheckoutError("VALIDATION_ERROR", next, { field: "cod" });
    }
    await writePlatformSetting(req.scope, "cod", next as unknown as Record<string, unknown>, actor.userId);
    await writeAuditLog(req.scope, req, {
      actor,
      action: "settings.cod_updated",
      resourceType: "platform_setting",
      resourceId: "cod",
      before,
      after: next,
    });
    res.status(200).json({ cod: next });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
