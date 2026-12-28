/**
 * Checkout, shipping serviceability, COD, guest order lookup, and Indian
 * address/tax validation contracts (`API_SPEC.md` §5.3, `PAYMENT_SPEC.md` §5–7).
 *
 * All money fields are integer paise (`*_paise`), matching the API money
 * convention. Storefront/backend share these helpers so client and server
 * validation agree.
 */

export interface IndianState {
  name: string;
  code: string;
}

/** Indian states/UTs with GST state codes (`place_of_supply`). */
export const INDIAN_STATES: IndianState[] = [
  { name: "Jammu and Kashmir", code: "01" },
  { name: "Himachal Pradesh", code: "02" },
  { name: "Punjab", code: "03" },
  { name: "Chandigarh", code: "04" },
  { name: "Uttarakhand", code: "05" },
  { name: "Haryana", code: "06" },
  { name: "Delhi", code: "07" },
  { name: "Rajasthan", code: "08" },
  { name: "Uttar Pradesh", code: "09" },
  { name: "Bihar", code: "10" },
  { name: "Sikkim", code: "11" },
  { name: "Arunachal Pradesh", code: "12" },
  { name: "Nagaland", code: "13" },
  { name: "Manipur", code: "14" },
  { name: "Mizoram", code: "15" },
  { name: "Tripura", code: "16" },
  { name: "Meghalaya", code: "17" },
  { name: "Assam", code: "18" },
  { name: "West Bengal", code: "19" },
  { name: "Jharkhand", code: "20" },
  { name: "Odisha", code: "21" },
  { name: "Chhattisgarh", code: "22" },
  { name: "Madhya Pradesh", code: "23" },
  { name: "Gujarat", code: "24" },
  { name: "Daman and Diu", code: "25" },
  { name: "Dadra and Nagar Haveli and Daman and Diu", code: "26" },
  { name: "Maharashtra", code: "27" },
  { name: "Karnataka", code: "29" },
  { name: "Goa", code: "30" },
  { name: "Lakshadweep", code: "31" },
  { name: "Kerala", code: "32" },
  { name: "Tamil Nadu", code: "33" },
  { name: "Puducherry", code: "34" },
  { name: "Andaman and Nicobar Islands", code: "35" },
  { name: "Telangana", code: "36" },
  { name: "Andhra Pradesh", code: "37" },
  { name: "Ladakh", code: "38" },
];

export const INDIAN_STATE_CODES = new Set(INDIAN_STATES.map((state) => state.code));

export function stateNameForCode(code: string | null | undefined): string | null {
  if (!code) return null;
  return INDIAN_STATES.find((state) => state.code === code)?.name ?? null;
}

export function stateCodeForName(name: string | null | undefined): string | null {
  if (!name) return null;
  const normalized = name.trim().toLowerCase();
  return (
    INDIAN_STATES.find((state) => state.name.toLowerCase() === normalized)?.code ?? null
  );
}

export function isValidPincode(value: string): boolean {
  return /^[1-9][0-9]{5}$/.test(value.trim());
}

/** Indian mobile numbers: 10 digits starting 6–9, optional +91/0 prefix. */
export function normalizePhone(value: string): string | null {
  const digits = value.replace(/\D/g, "");
  const local =
    digits.length === 12 && digits.startsWith("91")
      ? digits.slice(2)
      : digits.length === 11 && digits.startsWith("0")
        ? digits.slice(1)
        : digits;
  return /^[6-9][0-9]{9}$/.test(local) ? local : null;
}

export function isValidPhone(value: string): boolean {
  return normalizePhone(value) !== null;
}

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Validates an Indian GSTIN: 15-character structural format, valid GST state
 * code prefix, and mod-36 checksum.
 */
export function normalizeGstin(value: string): string | null {
  const gstin = value.trim().toUpperCase();
  return isValidGstin(gstin) ? gstin : null;
}

export function isValidGstin(value: string): boolean {
  const gstin = value.trim().toUpperCase();
  if (!GSTIN_REGEX.test(gstin)) return false;
  if (!INDIAN_STATE_CODES.has(gstin.slice(0, 2))) return false;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const digit = chars.indexOf(gstin[i]);
    if (digit < 0) return false;
    if (i % 2 === 1) {
      const doubled = digit * 2;
      sum += Math.floor(doubled / 36) + (doubled % 36);
    } else {
      sum += digit;
    }
  }
  const checkDigit = (36 - (sum % 36)) % 36;
  return chars[checkDigit] === gstin[14];
}

export type CodReason =
  | "pincode_unserviceable"
  | "over_cod_cap"
  | "cart_contains_ineligible_item";

export interface CodEligibility {
  available: boolean;
  fee_paise: number;
  cap_paise: number;
  reason: CodReason | null;
}

export interface ServiceabilityResponse {
  pincode: string;
  serviceable: boolean;
  city: string | null;
  state: string | null;
  state_code: string | null;
  eta_min_days: number | null;
  eta_max_days: number | null;
  cod: CodEligibility;
}

export interface ServiceabilityRequest {
  pincode: string;
  cart_id?: string;
  order_value_paise?: number;
}

export type PaymentMethod = "prepaid" | "cod";

export type CodStatus =
  | "not_applicable"
  | "pending_confirmation"
  | "confirmed"
  | "shipped"
  | "delivered"
  | "remittance_pending"
  | "settled"
  | "rto"
  | "cancelled";

export interface CheckoutConfig {
  region_id: string;
  currency_code: string;
  cod_fee_paise: number;
  cod_cap_paise: number;
  cod_confirmation_sla_hours: number;
  checkout_session_ttl_minutes: number;
  razorpay_mock: boolean;
  razorpay_key_id: string | null;
  shiprocket_mock: boolean;
}

export interface CheckoutAddress {
  full_name: string;
  phone: string;
  email: string;
  address_line1: string;
  address_line2?: string | null;
  landmark?: string | null;
  pincode: string;
  city: string;
  state: string;
  state_code?: string | null;
  gstin?: string | null;
  legal_business_name?: string | null;
}

export interface CheckoutTotals {
  item_total_paise: number;
  discount_paise: number;
  shipping_paise: number;
  cod_fee_paise: number;
  grand_total_paise: number;
  payable_now_paise: number;
  payable_on_delivery_paise: number;
}

export interface CheckoutPrepaidOrderRequest {
  cart_id: string;
  address: CheckoutAddress;
}

export interface CheckoutPrepaidOrderResponse {
  checkout_session_id: string;
  status: string;
  payment_method: "prepaid";
  razorpay_order_id: string;
  razorpay_key_id: string | null;
  amount_paise: number;
  currency: "INR";
  mock: boolean;
  totals: CheckoutTotals;
  customer: { name: string; email: string; phone: string };
}

export interface CheckoutPrepaidVerifyRequest {
  checkout_session_id: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
  mock?: boolean;
}

export interface CheckoutCodRequest {
  cart_id: string;
  address: CheckoutAddress;
}

export interface CheckoutResult {
  checkout_session_id: string;
  status: string;
  payment_method: PaymentMethod;
  order_id: string;
  display_id?: number | string | null;
  email: string;
  totals: CheckoutTotals;
  cod_status?: CodStatus;
  confirmation_due_at?: string | null;
  already_completed?: boolean;
}

export interface CheckoutSessionStatusResponse {
  checkout_session_id: string;
  status: string;
  payment_method: PaymentMethod;
  order_id: string | null;
  failure_reason: string | null;
  totals: CheckoutTotals;
  cod_status: CodStatus | null;
  expires_at: string | null;
}

export interface OrderLookupRequest {
  order_id: string;
  email: string;
}

export interface OrderSummaryItem {
  title: string;
  variant_title: string | null;
  quantity: number;
  unit_price_paise: number;
  total_paise: number;
  thumbnail: string | null;
}

export interface OrderSummary {
  order_id: string;
  display_id: number | string | null;
  status: string;
  payment_method: PaymentMethod;
  payment_status: string;
  cod_status: CodStatus | null;
  cod_fee_paise: number;
  cod_amount_due_paise: number;
  items: OrderSummaryItem[];
  item_total_paise: number;
  discount_paise: number;
  shipping_paise: number;
  tax_paise: number;
  grand_total_paise: number;
  currency: string;
  email: string;
  shipping_address: {
    full_name: string;
    phone: string | null;
    address_line1: string;
    address_line2: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  } | null;
  invoice: {
    available: boolean;
    invoice_number: string | null;
    url: string | null;
  };
  tracking: {
    available: boolean;
    awb: string | null;
    courier: string | null;
    status: string | null;
  };
  created_at: string;
}

export const COD_REASON_MESSAGES: Record<CodReason, string> = {
  pincode_unserviceable: "Cash on Delivery is not available for this pincode.",
  over_cod_cap: "Cash on Delivery is not available for orders above the COD limit.",
  cart_contains_ineligible_item: "Cash on Delivery is not available for an item in your cart.",
};

/** Converts Medusa major-unit INR amounts to integer paise. */
export function inrToPaise(amount: number | string | null | undefined): number {
  const value = Number(amount ?? 0);
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100);
}

export function formatIndianPhone(local10: string): string {
  return `+91 ${local10.slice(0, 5)} ${local10.slice(5)}`;
}

export function checkoutTotals(input: {
  item_total_paise: number;
  discount_paise: number;
  shipping_paise: number;
  cod_fee_paise: number;
  payment_method: PaymentMethod;
}): CheckoutTotals {
  const grandTotal = Math.max(
    0,
    input.item_total_paise -
      input.discount_paise +
      input.shipping_paise +
      input.cod_fee_paise
  );
  return {
    item_total_paise: input.item_total_paise,
    discount_paise: input.discount_paise,
    shipping_paise: input.shipping_paise,
    cod_fee_paise: input.cod_fee_paise,
    grand_total_paise: grandTotal,
    payable_now_paise: input.payment_method === "cod" ? 0 : grandTotal,
    payable_on_delivery_paise: input.payment_method === "cod" ? grandTotal : 0,
  };
}
