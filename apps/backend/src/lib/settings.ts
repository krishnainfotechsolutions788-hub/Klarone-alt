import type { MedusaContainer } from "@medusajs/framework/types";
import { getPg, rowsOf } from "./pg";

/**
 * Persistent runtime settings (`platform_setting`, Phase 7).
 *
 * Keys:
 * - `cod`: `{ cod_fee_paise, cod_cap_paise, cod_confirmation_sla_hours }`
 * - `policies`: `{ returns_window_days, warranty_summary, return_policy,
 *   privacy_policy, terms_of_service, shipping_policy, support_email }`
 * - `tax`: `{ tax_rate_pct, scheme, hsn, shipping_hsn, invoice_prefix,
 *   seller_legal_name, seller_gstin, seller_address, seller_state_code }`
 *
 * Values are cached in-process so synchronous config accessors
 * (`getCheckoutConfig`, `getInvoiceTaxConfig`) can honour admin overrides.
 * Env vars remain the defaults/fallbacks; the loader hydrates the cache at
 * startup and every PATCH refreshes it.
 */
export type PlatformSettingKey = "cod" | "policies" | "tax";

export interface CodSettings {
  cod_fee_paise: number;
  cod_cap_paise: number;
  cod_confirmation_sla_hours: number;
}

export interface PolicySettings {
  returns_window_days: number;
  warranty_summary: string;
  return_policy: string;
  privacy_policy: string;
  terms_of_service: string;
  shipping_policy: string;
  support_email: string;
}

export interface TaxSettings {
  tax_rate_pct?: number;
  scheme?: "gst_rate" | "margin";
  hsn?: string;
  shipping_hsn?: string;
  invoice_prefix?: string;
  seller_legal_name?: string;
  seller_gstin?: string;
  seller_address?: string;
  seller_state_code?: string;
}

const cache = new Map<string, Record<string, unknown>>();

export function getPlatformSetting<T extends object = Record<string, unknown>>(
  key: PlatformSettingKey
): T | undefined {
  return cache.get(key) as T | undefined;
}

export function setPlatformSettingCache(
  key: PlatformSettingKey,
  value: Record<string, unknown> | undefined
): void {
  if (!value) cache.delete(key);
  else cache.set(key, value);
}

export function clearPlatformSettingCache(): void {
  cache.clear();
}

/** Loads all persisted settings into the in-process cache. Never throws. */
export async function refreshPlatformSettings(container: MedusaContainer): Promise<void> {
  try {
    const pg = getPg(container);
    const rows = rowsOf<{ key: string; value: unknown }>(
      await pg.raw(`select "key", "value" from "platform_setting"`)
    );
    cache.clear();
    for (const row of rows) {
      const value =
        row.value && typeof row.value === "object" && !Array.isArray(row.value)
          ? (row.value as Record<string, unknown>)
          : null;
      if (value) cache.set(String(row.key), value);
    }
  } catch (error) {
    // Table may not exist before the Phase 7 migration runs.
    console.warn("[settings] could not load platform_setting", error);
  }
}

/** Upserts one settings document and updates the cache immediately. */
export async function writePlatformSetting(
  container: MedusaContainer,
  key: PlatformSettingKey,
  value: Record<string, unknown>,
  updatedBy: string | null
): Promise<Record<string, unknown>> {
  const pg = getPg(container);
  await pg.raw(
    `insert into "platform_setting" ("key", "value", "updated_by", "created_at", "updated_at")
     values (?, ?::jsonb, ?, now(), now())
     on conflict ("key") do update
       set "value" = excluded."value",
           "updated_by" = excluded."updated_by",
           "updated_at" = now()`,
    [key, JSON.stringify(value), updatedBy]
  );
  cache.set(key, value);
  return value;
}

export function defaultCodSettings(): CodSettings {
  const envNum = (name: string, fallback: number, min: number) => {
    const raw = Number(process.env[name]);
    return Number.isFinite(raw) && raw >= min ? Math.floor(raw) : fallback;
  };
  return {
    cod_fee_paise: envNum("COD_FEE_PAISE", 9900, 0),
    cod_cap_paise: envNum("COD_CAP_PAISE", 5000000, 0),
    cod_confirmation_sla_hours: envNum("COD_CONFIRMATION_SLA_HOURS", 24, 1),
  };
}

export function defaultPolicySettings(): PolicySettings {
  return {
    returns_window_days: 7,
    warranty_summary:
      "Every laptop is refurbished, quality-checked and covered by the warranty shown on its product page.",
    return_policy:
      "Returns are accepted for damaged, defective, wrong or not-as-described items within the returns window after delivery.",
    privacy_policy:
      "We collect only the information needed to fulfil your order and support you after purchase.",
    terms_of_service:
      "By ordering from Klarone you agree to our return, warranty and payment terms.",
    shipping_policy:
      "We ship across serviceable pincodes in India. Delivery timelines are shared after dispatch.",
    support_email: "support@klarone.in",
  };
}

export function normalizeCodSettings(
  current: CodSettings,
  patch: Record<string, unknown>
): CodSettings | string {
  const next = { ...current };
  const intField = (key: keyof CodSettings) => {
    if (!(key in patch) || patch[key] === undefined) return null;
    const value = Number(patch[key]);
    if (!Number.isFinite(value)) return `${key} must be a number`;
    if (value < 0) return `${key} must be >= 0`;
    return Math.floor(value);
  };
  const fee = intField("cod_fee_paise");
  if (typeof fee === "string") return fee;
  if (fee !== null) next.cod_fee_paise = fee;
  const cap = intField("cod_cap_paise");
  if (typeof cap === "string") return cap;
  if (cap !== null) next.cod_cap_paise = cap;
  const sla = intField("cod_confirmation_sla_hours");
  if (typeof sla === "string") return sla;
  if (sla !== null) {
    if (sla < 1 || sla > 168) return "cod_confirmation_sla_hours must be between 1 and 168";
    next.cod_confirmation_sla_hours = sla;
  }
  if (next.cod_fee_paise > next.cod_cap_paise && next.cod_cap_paise > 0) {
    return "cod_fee_paise cannot exceed cod_cap_paise";
  }
  return next;
}

const POLICY_TEXT_KEYS = [
  "warranty_summary",
  "return_policy",
  "privacy_policy",
  "terms_of_service",
  "shipping_policy",
] as const;

export function normalizePolicySettings(
  current: PolicySettings,
  patch: Record<string, unknown>
): PolicySettings | string {
  const next = { ...current };
  if (patch.returns_window_days !== undefined) {
    const days = Number(patch.returns_window_days);
    if (!Number.isFinite(days) || days < 0 || days > 90) {
      return "returns_window_days must be a number between 0 and 90";
    }
    next.returns_window_days = Math.floor(days);
  }
  for (const key of POLICY_TEXT_KEYS) {
    if (patch[key] === undefined) continue;
    if (typeof patch[key] !== "string") return `${key} must be a string`;
    const text = (patch[key] as string).trim();
    if (text.length > 5000) return `${key} must be 5000 characters or fewer`;
    next[key] = text;
  }
  if (patch.support_email !== undefined) {
    if (typeof patch.support_email !== "string") return "support_email must be a string";
    const email = patch.support_email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "support_email must be a valid email";
    next.support_email = email;
  }
  return next;
}

export function normalizeTaxSettings(
  current: TaxSettings,
  patch: Record<string, unknown>
): TaxSettings | string {
  const next: TaxSettings = { ...current };
  if (patch.tax_rate_pct !== undefined) {
    const rate = Number(patch.tax_rate_pct);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50) {
      return "tax_rate_pct must be a number between 0 and 50";
    }
    next.tax_rate_pct = Math.round(rate * 100) / 100;
  }
  if (patch.scheme !== undefined) {
    const scheme = String(patch.scheme);
    if (scheme !== "gst_rate" && scheme !== "margin") {
      return 'scheme must be "gst_rate" or "margin"';
    }
    next.scheme = scheme;
  }
  for (const key of ["hsn", "shipping_hsn", "invoice_prefix"] as const) {
    if (patch[key] === undefined) continue;
    const value = String(patch[key]).trim();
    if (!/^[A-Za-z0-9]{1,12}$/.test(value)) return `${key} must be 1-12 alphanumeric characters`;
    next[key] = value;
  }
  if (patch.seller_state_code !== undefined) {
    const code = String(patch.seller_state_code).trim();
    if (!/^\d{2}$/.test(code)) return "seller_state_code must be a 2-digit GST state code";
    next.seller_state_code = code;
  }
  for (const key of ["seller_legal_name", "seller_gstin", "seller_address"] as const) {
    if (patch[key] === undefined) continue;
    if (typeof patch[key] !== "string") return `${key} must be a string`;
    const value = (patch[key] as string).trim();
    if (value.length > 300) return `${key} must be 300 characters or fewer`;
    next[key] = key === "seller_gstin" ? value.toUpperCase() : value;
  }
  return next;
}

export function resolveCodSettings(): CodSettings {
  const persisted = getPlatformSetting<Partial<CodSettings>>("cod");
  const defaults = defaultCodSettings();
  return {
    cod_fee_paise:
      typeof persisted?.cod_fee_paise === "number"
        ? persisted.cod_fee_paise
        : defaults.cod_fee_paise,
    cod_cap_paise:
      typeof persisted?.cod_cap_paise === "number" ? persisted.cod_cap_paise : defaults.cod_cap_paise,
    cod_confirmation_sla_hours:
      typeof persisted?.cod_confirmation_sla_hours === "number"
        ? persisted.cod_confirmation_sla_hours
        : defaults.cod_confirmation_sla_hours,
  };
}

export function resolvePolicySettings(): PolicySettings {
  const persisted = getPlatformSetting<Partial<PolicySettings>>("policies");
  return { ...defaultPolicySettings(), ...(persisted ?? {}) };
}
