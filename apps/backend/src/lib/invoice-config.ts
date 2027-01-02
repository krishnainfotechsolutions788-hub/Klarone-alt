import { isValidGstin, stateNameForCode, type GstScheme } from "@klarone/shared";
import { isProductionEnvironment } from "./checkout-config";
import { getPlatformSetting, type TaxSettings } from "./settings";

/**
 * GST invoice configuration.
 *
 * Provisional defaults (clearly labelled, non-production only) until the CA
 * confirms OD-002 (rate / margin scheme) and OD-004 (legal entity + GSTIN):
 * - 18% GST-inclusive tax rate (gst_rate scheme), HSN 8471 for laptops
 * - seller state Maharashtra (27)
 *
 * Production refuses to issue invoices unless the seller env vars are set.
 */
export interface SellerSnapshot {
  legal_name: string;
  gstin: string;
  address: string;
  state_code: string;
  state_name: string;
  provisional: boolean;
}

export interface InvoiceTaxConfig {
  tax_rate_pct: number;
  scheme: GstScheme;
  hsn: string;
  shipping_hsn: string;
  base_prefix: string;
  provisional: boolean;
}

export const PROVISIONAL_SELLER: SellerSnapshot = {
  legal_name: "Klarone (Provisional Seller - OD-004)",
  gstin: "27AAAPL1234A1ZI",
  address:
    "Klarone Refurbished Technologies (Provisional address - OD-004), Mumbai, Maharashtra 400001",
  state_code: "27",
  state_name: "Maharashtra",
  provisional: true,
};

function envOr(name: string): string {
  return process.env[name]?.trim() ?? "";
}

export function getSellerSnapshot(): SellerSnapshot {
  const tax = getPlatformSetting<TaxSettings>("tax") ?? {};
  const legalName = (tax.seller_legal_name?.trim() || envOr("KLARONE_SELLER_LEGAL_NAME"));
  const gstin = (tax.seller_gstin?.trim() || envOr("KLARONE_SELLER_GSTIN")).toUpperCase();
  const address = (tax.seller_address?.trim() || envOr("KLARONE_SELLER_ADDRESS"));
  const stateCode = tax.seller_state_code?.trim() || envOr("KLARONE_SELLER_STATE_CODE") || "27";
  const complete = Boolean(legalName && gstin && address);
  if (complete) {
    if (!isValidGstin(gstin)) {
      throw new Error("SELLER_GSTIN_INVALID");
    }
    return {
      legal_name: legalName,
      gstin,
      address,
      state_code: stateCode,
      state_name: stateNameForCode(stateCode) ?? stateCode,
      provisional: false,
    };
  }
  if (isProductionEnvironment()) {
    throw new Error(
      "SELLER_CONFIG_MISSING: set KLARONE_SELLER_LEGAL_NAME, KLARONE_SELLER_GSTIN, KLARONE_SELLER_ADDRESS, KLARONE_SELLER_STATE_CODE"
    );
  }
  return PROVISIONAL_SELLER;
}

export function getInvoiceTaxConfig(): InvoiceTaxConfig {
  const tax = getPlatformSetting<TaxSettings>("tax") ?? {};
  const runtimeRate = tax.tax_rate_pct;
  const rawRate = Number(
    (typeof runtimeRate === "number" ? runtimeRate : undefined) ??
      (envOr("KLARONE_GST_TAX_RATE_PCT") || "18")
  );
  const taxRate = Number.isFinite(rawRate) && rawRate >= 0 && rawRate <= 50 ? rawRate : 18;
  const rawScheme = (tax.scheme || envOr("KLARONE_GST_SCHEME")).toLowerCase();
  const scheme: GstScheme = rawScheme === "margin" ? "margin" : "gst_rate";
  return {
    tax_rate_pct: taxRate,
    scheme,
    hsn: tax.hsn?.trim() || envOr("KLARONE_INVOICE_HSN") || "8471",
    shipping_hsn: tax.shipping_hsn?.trim() || envOr("KLARONE_INVOICE_SHIPPING_HSN") || "996812",
    base_prefix: tax.invoice_prefix?.trim() || envOr("KLARONE_INVOICE_PREFIX") || "KLRN",
    provisional:
      scheme !== "gst_rate" ||
      (typeof runtimeRate !== "number" && !envOr("KLARONE_GST_TAX_RATE_PCT")),
  };
}
