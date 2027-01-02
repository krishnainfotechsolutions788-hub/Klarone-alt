import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../lib/api";
import { getPlatformSetting, normalizeTaxSettings, writePlatformSetting, type TaxSettings } from "../../../../lib/settings";
import { getSettingsSnapshot } from "../../../../lib/settings-api";

/** GET /admin/settings/tax — persisted overrides + effective invoice tax config. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.status(200).json({ tax: getSettingsSnapshot().tax });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/** PATCH /admin/settings/tax — update tax rate, scheme, HSN/prefix or seller details. */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const before = getPlatformSetting<TaxSettings>("tax") ?? {};
    const next = normalizeTaxSettings(before, bodyOf(req));
    if (typeof next === "string") {
      throw new CheckoutError("VALIDATION_ERROR", next, { field: "tax" });
    }
    await writePlatformSetting(req.scope, "tax", next as unknown as Record<string, unknown>, actor.userId);
    await writeAuditLog(req.scope, req, {
      actor,
      action: "settings.tax_updated",
      resourceType: "platform_setting",
      resourceId: "tax",
      before,
      after: next,
    });
    res.status(200).json({ tax: getSettingsSnapshot().tax });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
