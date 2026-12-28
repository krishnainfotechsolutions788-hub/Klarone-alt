import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../../lib/internal-key";
import { handleRouteError, sendError } from "../../../../lib/api";
import { getCheckoutConfig } from "../../../../lib/checkout-config";
import type { CheckoutConfig } from "@klarone/shared";

/**
 * GET /store/checkout/config (internal)
 * Runtime checkout/COD config for the storefront BFF.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;
  try {
    const query: any = req.scope.resolve("query");
    const { data } = await query.graph({
      entity: "region",
      fields: ["id", "currency_code"],
      filters: { currency_code: "inr" },
    });
    const region = (data ?? [])[0];
    if (!region?.id) {
      sendError(
        req,
        res,
        "SERVICE_UNAVAILABLE",
        "Store region is not configured. Please try again later."
      );
      return;
    }
    const config = getCheckoutConfig();
    const body: CheckoutConfig = {
      region_id: String(region.id),
      currency_code: "inr",
      cod_fee_paise: config.codFeePaise,
      cod_cap_paise: config.codCapPaise,
      cod_confirmation_sla_hours: config.codConfirmationSlaHours,
      checkout_session_ttl_minutes: config.checkoutSessionTtlMinutes,
      razorpay_mock: config.razorpayMock,
      razorpay_key_id: config.razorpayKeyId,
      shiprocket_mock: config.shiprocketMock,
    };
    res.setHeader("Cache-Control", "private, max-age=30");
    res.status(200).json(body);
  } catch (error) {
    handleRouteError(req, res, error);
  }
}
