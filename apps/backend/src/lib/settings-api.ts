import type { MedusaContainer } from "@medusajs/framework/types";
import { getCheckoutConfig, isProductionEnvironment } from "./checkout-config";
import { getInvoiceTaxConfig, getSellerSnapshot } from "./invoice-config";
import { loadAiConfig } from "./ai-store";
import { getPg } from "./pg";
import {
  getPlatformSetting,
  resolveCodSettings,
  resolvePolicySettings,
  type CodSettings,
  type PolicySettings,
  type TaxSettings,
} from "./settings";

export interface SettingsSnapshot {
  cod: CodSettings;
  policies: PolicySettings;
  tax: {
    persisted: TaxSettings;
    effective: {
      tax_rate_pct: number;
      scheme: string;
      hsn: string;
      shipping_hsn: string;
      invoice_prefix: string;
      provisional: boolean;
      seller: {
        legal_name: string;
        gstin: string;
        address: string;
        state_code: string;
        provisional: boolean;
      } | null;
    };
  };
}

/** Current effective runtime settings (persisted overrides + env defaults). */
export function getSettingsSnapshot(): SettingsSnapshot {
  const taxEffective = getInvoiceTaxConfig();
  let seller: SettingsSnapshot["tax"]["effective"]["seller"] = null;
  try {
    const snap = getSellerSnapshot();
    seller = {
      legal_name: snap.legal_name,
      gstin: snap.gstin,
      address: snap.address,
      state_code: snap.state_code,
      provisional: snap.provisional,
    };
  } catch {
    seller = null;
  }
  return {
    cod: resolveCodSettings(),
    policies: resolvePolicySettings(),
    tax: {
      persisted: getPlatformSetting<TaxSettings>("tax") ?? {},
      effective: {
        tax_rate_pct: taxEffective.tax_rate_pct,
        scheme: taxEffective.scheme,
        hsn: taxEffective.hsn,
        shipping_hsn: taxEffective.shipping_hsn,
        invoice_prefix: taxEffective.base_prefix,
        provisional: taxEffective.provisional,
        seller,
      },
    },
  };
}

export async function getIntegrationStatus(container: MedusaContainer) {
  const checkout = getCheckoutConfig();
  const has = (name: string) => Boolean(process.env[name]?.trim());
  const r2Configured = Boolean(
    has("S3_BUCKET") && has("S3_ENDPOINT") && has("S3_ACCESS_KEY_ID") && has("S3_SECRET_ACCESS_KEY")
  );
  let aiKillSwitch = false;
  let aiPrimaryModel: string | null = null;
  let aiFallbackModel: string | null = null;
  try {
    const config = await loadAiConfig(getPg(container));
    aiKillSwitch = config.kill_switch;
    aiPrimaryModel = config.primary_model;
    aiFallbackModel = config.fallback_model;
  } catch {
    // AI tables may be empty before seeding; status still reports provider config.
  }
  return {
    environment: isProductionEnvironment() ? "production" : "non_production",
    mode: {
      razorpay: checkout.razorpayMock ? "mock" : "live",
      shiprocket: checkout.shiprocketMock ? "mock" : "live",
      email: has("RESEND_API_KEY") ? "live" : "mock",
    },
    providers: {
      razorpay: { configured: has("RAZORPAY_KEY_ID") && has("RAZORPAY_KEY_SECRET") },
      shiprocket: { configured: has("SHIPROCKET_EMAIL") && has("SHIPROCKET_PASSWORD") },
      resend: { configured: has("RESEND_API_KEY") },
      r2: { configured: r2Configured },
      groq: { configured: has("GROQ_API_KEY") },
      gemini_embeddings: { configured: has("GEMINI_API_KEY") || has("GOOGLE_GENERATIVE_AI_API_KEY") },
      google_oauth: { configured: has("GOOGLE_CLIENT_ID") && has("GOOGLE_CLIENT_SECRET") },
      sentry: { configured: has("SENTRY_DSN") },
      upstash_redis: { configured: has("UPSTASH_REDIS_REST_URL") && has("UPSTASH_REDIS_REST_TOKEN") },
      posthog: { configured: has("POSTHOG_API_KEY") },
      ga4: { configured: has("GA4_MEASUREMENT_ID") && has("GA4_API_SECRET") },
    },
    ai: {
      kill_switch: aiKillSwitch,
      primary_model: aiPrimaryModel,
      fallback_model: aiFallbackModel,
    },
  };
}
