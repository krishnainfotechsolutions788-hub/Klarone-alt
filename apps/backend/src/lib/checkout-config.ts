/** Runtime config for checkout, COD and provider modes. */

import { resolveCodSettings } from "./settings";

function envNumber(name: string, fallback: number, min = 0): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min) return fallback;
  return Math.floor(value);
}

export function isProductionEnvironment(): boolean {
  const env = (process.env.KLARONE_ENV ?? process.env.NODE_ENV ?? "").toLowerCase();
  return env === "production";
}

export interface CheckoutConfigValues {
  regionId?: string;
  codFeePaise: number;
  codCapPaise: number;
  codConfirmationSlaHours: number;
  checkoutSessionTtlMinutes: number;
  razorpayKeyId: string | null;
  razorpayMock: boolean;
  shiprocketMock: boolean;
}

const DEFAULTS = {
  codFeePaise: 9900,
  codCapPaise: 5000000,
  codConfirmationSlaHours: 24,
  checkoutSessionTtlMinutes: 20,
};

/** COD fee/cap/SLA and session TTL (`OD-005` / `OD-P01` provisional defaults). */
export function getCheckoutConfig(): Omit<CheckoutConfigValues, "regionId"> {
  const prod = isProductionEnvironment();
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  const razorpayConfigured = Boolean(keyId && keySecret);
  const shiprocketConfigured = Boolean(
    process.env.SHIPROCKET_EMAIL?.trim() && process.env.SHIPROCKET_PASSWORD?.trim()
  );
  // Mock mode is allowed only outside production, and never when explicit
  // production keys are present (explicit RAZORPAY_MOCK=true overrides locally).
  const razorpayMock = !prod
    ? process.env.RAZORPAY_MOCK === "true" || !razorpayConfigured
    : false;
  const shiprocketMock = !prod
    ? process.env.SHIPROCKET_MOCK === "true" || !shiprocketConfigured
    : false;

  // Admin settings (`platform_setting.cod`) override env defaults at runtime.
  const cod = resolveCodSettings();
  return {
    codFeePaise: cod.cod_fee_paise,
    codCapPaise: cod.cod_cap_paise,
    codConfirmationSlaHours: cod.cod_confirmation_sla_hours,
    checkoutSessionTtlMinutes: envNumber(
      "CHECKOUT_SESSION_TTL_MINUTES",
      DEFAULTS.checkoutSessionTtlMinutes,
      5
    ),
    razorpayKeyId: razorpayMock ? null : keyId || null,
    razorpayMock,
    shiprocketMock,
  };
}
