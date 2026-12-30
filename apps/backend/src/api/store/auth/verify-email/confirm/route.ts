import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../../lib/api";
import { enforceRateLimit } from "../../../../../lib/rate-limit";
import { confirmEmailVerification } from "../../../../../lib/account";

/**
 * POST /store/auth/verify-email/confirm (internal)
 * Consumes the signed verification token and marks the customer email verified.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "verify-email-confirm", limit: 20 })) return;
  try {
    const token = (stringField(bodyOf(req), "token") ?? "").trim();
    if (!token) {
      sendError(req, res, "VALIDATION_ERROR", "Verification token is required.", {
        field: "token",
      });
      return;
    }
    const result = await confirmEmailVerification(req.scope, token);
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
