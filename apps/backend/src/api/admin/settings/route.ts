import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, adminHasPermission, writeAuditLog } from "../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError, isRecord } from "../../../lib/api";
import {
  normalizeCodSettings,
  normalizePolicySettings,
  normalizeTaxSettings,
  resolveCodSettings,
  resolvePolicySettings,
  writePlatformSetting,
  getPlatformSetting,
  type TaxSettings,
} from "../../../lib/settings";
import { getSettingsSnapshot } from "../../../lib/settings-api";

/** GET /admin/settings — current COD, policy and tax settings. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    res.status(200).json(getSettingsSnapshot());
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

/**
 * PATCH /admin/settings — partial update `{ cod?, policies?, tax? }`.
 * Tax changes additionally require `tax.settings.manage`.
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    const actor = adminActorOf(req)!;
    const body = bodyOf(req);
    const changed: string[] = [];

    if (body.cod !== undefined) {
      if (!isRecord(body.cod)) {
        throw new CheckoutError("VALIDATION_ERROR", "cod must be an object.", { field: "cod" });
      }
      const before = resolveCodSettings();
      const next = normalizeCodSettings(before, body.cod);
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
      changed.push("cod");
    }

    if (body.policies !== undefined) {
      if (!isRecord(body.policies)) {
        throw new CheckoutError("VALIDATION_ERROR", "policies must be an object.", {
          field: "policies",
        });
      }
      const before = resolvePolicySettings();
      const next = normalizePolicySettings(before, body.policies);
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
      changed.push("policies");
    }

    if (body.tax !== undefined) {
      if (!adminHasPermission(req, "tax.settings.manage")) {
        throw new CheckoutError("FORBIDDEN", "You don't have permission to change tax settings.");
      }
      if (!isRecord(body.tax)) {
        throw new CheckoutError("VALIDATION_ERROR", "tax must be an object.", { field: "tax" });
      }
      const before = getPlatformSetting<TaxSettings>("tax") ?? {};
      const next = normalizeTaxSettings(before, body.tax);
      if (typeof next === "string") {
        throw new CheckoutError("VALIDATION_ERROR", next, { field: "tax" });
      }
      await writePlatformSetting(
        req.scope,
        "tax",
        next as unknown as Record<string, unknown>,
        actor.userId
      );
      await writeAuditLog(req.scope, req, {
        actor,
        action: "settings.tax_updated",
        resourceType: "platform_setting",
        resourceId: "tax",
        before,
        after: next,
      });
      changed.push("tax");
    }

    if (changed.length === 0) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "Provide at least one of cod, policies, or tax to update."
      );
    }
    res.status(200).json({ updated: changed, settings: getSettingsSnapshot() });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
