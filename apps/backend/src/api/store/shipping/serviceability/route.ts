import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { bodyOf, handleRouteError, sendError, stringField } from "../../../../lib/api";
import { enforceRateLimit } from "../../../../lib/rate-limit";
import { checkServiceability } from "../../../../lib/serviceability";
import { isValidPincode } from "@klarone/shared";

/**
 * POST /store/shipping/serviceability (internal)
 * Pincode serviceability, ETA and COD eligibility (`API_SPEC.md` §5.3).
 * Rate limit: 30/min per IP.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  if (!enforceRateLimit(req, res, { name: "serviceability", limit: 30 })) return;
  try {
    const body = bodyOf(req);
    const pincode = (stringField(body, "pincode") ?? "").trim();
    if (!isValidPincode(pincode)) {
      sendError(req, res, "VALIDATION_ERROR", "Enter a valid 6-digit Indian pincode.", {
        field: "pincode",
      });
      return;
    }
    const cartId = stringField(body, "cart_id")?.trim() || undefined;
    const orderValueRaw = body.order_value_paise;
    let orderValuePaise: number | undefined;
    if (orderValueRaw !== undefined && orderValueRaw !== null) {
      const value = Number(orderValueRaw);
      if (!Number.isFinite(value) || value < 0) {
        sendError(req, res, "VALIDATION_ERROR", "order_value_paise must be a positive integer.", {
          field: "order_value_paise",
        });
        return;
      }
      orderValuePaise = Math.round(value);
    }
    const result = await checkServiceability(req.scope, {
      pincode,
      cartId,
      orderValuePaise,
    });
    res.setHeader("Cache-Control", "private, max-age=60");
    res.status(200).json(result);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
