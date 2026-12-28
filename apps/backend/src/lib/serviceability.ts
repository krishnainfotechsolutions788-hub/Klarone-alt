import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  type CodEligibility,
  type CodReason,
  type ServiceabilityResponse,
  isValidPincode,
  stateNameForCode,
} from "@klarone/shared";
import { getPg, rowsOf } from "./pg";
import { CheckoutError } from "./api";
import { getCheckoutConfig } from "./checkout-config";
import { realItems, retrieveCartSnapshot } from "./cart";

interface NetworkResult {
  serviceable: boolean;
  city: string | null;
  state: string | null;
  state_code: string | null;
  eta_min_days: number | null;
  eta_max_days: number | null;
  cod_available: boolean;
}

interface CityEntry {
  prefix: string;
  city: string;
  state: string;
  state_code: string;
  eta_min: number;
  eta_max: number;
}

/**
 * Offline/development serviceability table (major Indian pincode prefixes).
 * Used when Shiprocket credentials are absent outside production (mock mode).
 * `9xxxxx` pincodes are treated as unserviceable for testing.
 */
const MOCK_CITIES: CityEntry[] = [
  { prefix: "400", city: "Mumbai", state: "Maharashtra", state_code: "27", eta_min: 2, eta_max: 3 },
  { prefix: "411", city: "Pune", state: "Maharashtra", state_code: "27", eta_min: 2, eta_max: 4 },
  { prefix: "440", city: "Nagpur", state: "Maharashtra", state_code: "27", eta_min: 3, eta_max: 5 },
  { prefix: "110", city: "New Delhi", state: "Delhi", state_code: "07", eta_min: 2, eta_max: 4 },
  { prefix: "122", city: "Gurugram", state: "Haryana", state_code: "06", eta_min: 2, eta_max: 4 },
  { prefix: "201", city: "Noida", state: "Uttar Pradesh", state_code: "09", eta_min: 2, eta_max: 4 },
  { prefix: "560", city: "Bengaluru", state: "Karnataka", state_code: "29", eta_min: 3, eta_max: 5 },
  { prefix: "600", city: "Chennai", state: "Tamil Nadu", state_code: "33", eta_min: 3, eta_max: 5 },
  { prefix: "641", city: "Coimbatore", state: "Tamil Nadu", state_code: "33", eta_min: 4, eta_max: 6 },
  { prefix: "500", city: "Hyderabad", state: "Telangana", state_code: "36", eta_min: 3, eta_max: 5 },
  { prefix: "380", city: "Ahmedabad", state: "Gujarat", state_code: "24", eta_min: 3, eta_max: 5 },
  { prefix: "700", city: "Kolkata", state: "West Bengal", state_code: "19", eta_min: 3, eta_max: 5 },
  { prefix: "302", city: "Jaipur", state: "Rajasthan", state_code: "08", eta_min: 3, eta_max: 5 },
  { prefix: "226", city: "Lucknow", state: "Uttar Pradesh", state_code: "09", eta_min: 3, eta_max: 5 },
  { prefix: "160", city: "Chandigarh", state: "Chandigarh", state_code: "04", eta_min: 3, eta_max: 5 },
  { prefix: "751", city: "Bhubaneswar", state: "Odisha", state_code: "21", eta_min: 4, eta_max: 6 },
  { prefix: "781", city: "Guwahati", state: "Assam", state_code: "18", eta_min: 5, eta_max: 7 },
  { prefix: "682", city: "Kochi", state: "Kerala", state_code: "32", eta_min: 4, eta_max: 6 },
  { prefix: "695", city: "Thiruvananthapuram", state: "Kerala", state_code: "32", eta_min: 4, eta_max: 6 },
  { prefix: "452", city: "Indore", state: "Madhya Pradesh", state_code: "23", eta_min: 3, eta_max: 5 },
  { prefix: "462", city: "Bhopal", state: "Madhya Pradesh", state_code: "23", eta_min: 3, eta_max: 5 },
  { prefix: "800", city: "Patna", state: "Bihar", state_code: "10", eta_min: 4, eta_max: 6 },
  { prefix: "834", city: "Ranchi", state: "Jharkhand", state_code: "20", eta_min: 4, eta_max: 6 },
  { prefix: "492", city: "Raipur", state: "Chhattisgarh", state_code: "22", eta_min: 4, eta_max: 6 },
  { prefix: "403", city: "Panaji", state: "Goa", state_code: "30", eta_min: 4, eta_max: 6 },
];

const FIRST_DIGIT_STATE: Record<string, { state: string; state_code: string }> = {
  "1": { state: "Delhi", state_code: "07" },
  "2": { state: "Uttar Pradesh", state_code: "09" },
  "3": { state: "Rajasthan", state_code: "08" },
  "4": { state: "Maharashtra", state_code: "27" },
  "5": { state: "Telangana", state_code: "36" },
  "6": { state: "Tamil Nadu", state_code: "33" },
  "7": { state: "West Bengal", state_code: "19" },
  "8": { state: "Bihar", state_code: "10" },
};

function mockNetworkLookup(pincode: string): NetworkResult {
  if (pincode.startsWith("9")) {
    return {
      serviceable: false,
      city: null,
      state: null,
      state_code: null,
      eta_min_days: null,
      eta_max_days: null,
      cod_available: false,
    };
  }
  const city = MOCK_CITIES.find((entry) => pincode.startsWith(entry.prefix));
  if (city) {
    return {
      serviceable: true,
      city: city.city,
      state: city.state,
      state_code: city.state_code,
      eta_min_days: city.eta_min,
      eta_max_days: city.eta_max,
      cod_available: true,
    };
  }
  const fallback = FIRST_DIGIT_STATE[pincode[0]];
  return {
    serviceable: Boolean(fallback),
    city: fallback ? "Serviceable Location" : null,
    state: fallback?.state ?? null,
    state_code: fallback?.state_code ?? null,
    eta_min_days: fallback ? 3 : null,
    eta_max_days: fallback ? 6 : null,
    cod_available: Boolean(fallback),
  };
}

let shiprocketToken: { token: string; expiresAt: number } | null = null;

async function getShiprocketToken(): Promise<string> {
  if (shiprocketToken && shiprocketToken.expiresAt > Date.now()) {
    return shiprocketToken.token;
  }
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD?.trim();
  if (!email || !password) {
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Pincode serviceability is temporarily unavailable."
    );
  }
  const res = await fetch("https://apiv2.shiprocket.in/v1/external/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Pincode serviceability is temporarily unavailable."
    );
  }
  const json = (await res.json()) as { token?: string };
  if (!json.token) {
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Pincode serviceability is temporarily unavailable."
    );
  }
  shiprocketToken = { token: json.token, expiresAt: Date.now() + 20 * 60 * 60 * 1000 };
  return json.token;
}

async function realNetworkLookup(pincode: string): Promise<NetworkResult> {
  try {
    const token = await getShiprocketToken();
    const pickup =
      process.env.SHIPROCKET_PICKUP_POSTCODE?.trim() ||
      process.env.SHIPROCKET_PICKUP_PINCODE?.trim() ||
      "421302";
    const url = `https://apiv2.shiprocket.in/v1/external/courier/serviceability/?pickup_postcode=${encodeURIComponent(
      pickup
    )}&delivery_postcode=${encodeURIComponent(pincode)}&weight=1.5&cod=1`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`Shiprocket ${res.status}`);
    const json = (await res.json()) as any;
    const couriers: any[] =
      json?.data?.available_courier_companies ??
      json?.data?.couriers ??
      [];
    const codCourier = couriers.find((courier) => courier.cod === 1 || courier.cod === true);
    const courier = codCourier ?? couriers[0];
    if (!courier) {
      return {
        serviceable: false,
        city: null,
        state: null,
        state_code: null,
        eta_min_days: null,
        eta_max_days: null,
        cod_available: false,
      };
    }
    const etd = Number(courier.etd ?? courier.estimated_delivery_days);
    const etaMin = Number.isFinite(etd) && etd > 0 ? Math.max(1, Math.round(etd)) : 3;
    const city = courier.city ?? json?.data?.destination_city ?? null;
    const state = courier.state ?? json?.data?.destination_state ?? null;
    const stateCode = state ? stateNameToCode(state) : null;
    return {
      serviceable: true,
      city,
      state,
      state_code: stateCode,
      eta_min_days: etaMin,
      eta_max_days: etaMin + 2,
      cod_available: Boolean(codCourier),
    };
  } catch (error) {
    if (error instanceof CheckoutError) throw error;
    console.error("[serviceability] Shiprocket lookup failed", error);
    throw new CheckoutError(
      "SERVICE_UNAVAILABLE",
      "Pincode serviceability is temporarily unavailable."
    );
  }
}

function stateNameToCode(state: string): string | null {
  const normalized = state.trim().toLowerCase();
  const found = MOCK_CITIES.find((entry) => entry.state.toLowerCase() === normalized);
  if (found) return found.state_code;
  for (const [code, name] of Object.entries({
    "01": "Jammu and Kashmir",
    "02": "Himachal Pradesh",
    "03": "Punjab",
    "05": "Uttarakhand",
    "06": "Haryana",
    "07": "Delhi",
    "08": "Rajasthan",
    "09": "Uttar Pradesh",
    "10": "Bihar",
    "18": "Assam",
    "19": "West Bengal",
    "20": "Jharkhand",
    "21": "Odisha",
    "22": "Chhattisgarh",
    "23": "Madhya Pradesh",
    "24": "Gujarat",
    "27": "Maharashtra",
    "29": "Karnataka",
    "30": "Goa",
    "32": "Kerala",
    "33": "Tamil Nadu",
    "36": "Telangana",
    "37": "Andhra Pradesh",
  })) {
    if (name.toLowerCase() === normalized) return code;
  }
  return stateNameForCode(normalized) ?? null;
}

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function readCachedPincode(
  container: MedusaContainer,
  pincode: string
): Promise<NetworkResult | null> {
  try {
    const pg = getPg(container);
    const rows = rowsOf<any>(
      await pg.raw(
        `select pincode, serviceable, city, state, state_code, eta_min_days, eta_max_days, cod_available, expires_at
           from "shiprocket_pincode_cache" where pincode = ? limit 1`,
        [pincode]
      )
    );
    const row = rows[0];
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) return null;
    return {
      serviceable: Boolean(row.serviceable),
      city: row.city ?? null,
      state: row.state ?? null,
      state_code: row.state_code ?? null,
      eta_min_days: row.eta_min_days ?? null,
      eta_max_days: row.eta_max_days ?? null,
      cod_available: Boolean(row.cod_available),
    };
  } catch (error) {
    // Cache should never block serviceability.
    console.warn("[serviceability] pincode cache read skipped", (error as Error)?.message);
    return null;
  }
}

async function writeCachedPincode(
  container: MedusaContainer,
  pincode: string,
  result: NetworkResult,
  feePaise: number,
  capPaise: number
): Promise<void> {
  try {
    const pg = getPg(container);
    const expiresAt = new Date(Date.now() + CACHE_TTL_MS);
    await pg.raw(
      `insert into "shiprocket_pincode_cache"
         (pincode, serviceable, city, state, state_code, eta_min_days, eta_max_days, cod_available, cod_fee_paise, cod_cap_paise, expires_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (pincode) do update set
         serviceable = excluded.serviceable,
         city = excluded.city,
         state = excluded.state,
         state_code = excluded.state_code,
         eta_min_days = excluded.eta_min_days,
         eta_max_days = excluded.eta_max_days,
         cod_available = excluded.cod_available,
         cod_fee_paise = excluded.cod_fee_paise,
         cod_cap_paise = excluded.cod_cap_paise,
         expires_at = excluded.expires_at`,
      [
        pincode,
        result.serviceable,
        result.city,
        result.state,
        result.state_code,
        result.eta_min_days,
        result.eta_max_days,
        result.cod_available,
        feePaise,
        capPaise,
        expiresAt,
      ]
    );
  } catch (error) {
    console.warn("[serviceability] pincode cache write skipped", (error as Error)?.message);
  }
}

export async function lookupPincodeNetwork(
  container: MedusaContainer,
  pincode: string
): Promise<NetworkResult> {
  if (!isValidPincode(pincode)) {
    throw new CheckoutError("VALIDATION_ERROR", "Enter a valid 6-digit Indian pincode.", {
      field: "pincode",
    });
  }
  const config = getCheckoutConfig();
  const cached = await readCachedPincode(container, pincode);
  if (cached) return cached;
  const result = config.shiprocketMock
    ? mockNetworkLookup(pincode)
    : await realNetworkLookup(pincode);
  await writeCachedPincode(container, pincode, result, config.codFeePaise, config.codCapPaise);
  return result;
}

export async function cartContainsCodIneligibleItem(
  container: MedusaContainer,
  cartId: string
): Promise<boolean> {
  const cart = await retrieveCartSnapshot(container, cartId);
  const lines = realItems(cart);
  if (lines.some((line) => line.metadata?.cod_ineligible === true)) return true;
  const productIds = Array.from(
    new Set(lines.map((line) => line.product_id).filter((id): id is string => Boolean(id)))
  );
  if (productIds.length === 0) return false;
  const query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id", "metadata"],
    filters: { id: productIds },
  });
  return (products ?? []).some((product: any) => product.metadata?.cod_ineligible === true);
}

export interface ServiceabilityInput {
  pincode: string;
  cartId?: string;
  orderValuePaise?: number;
}

export async function checkServiceability(
  container: MedusaContainer,
  input: ServiceabilityInput
): Promise<ServiceabilityResponse> {
  const pincode = input.pincode.trim();
  const network = await lookupPincodeNetwork(container, pincode);
  const config = getCheckoutConfig();
  const feePaise = config.codFeePaise;
  const capPaise = config.codCapPaise;

  let orderValuePaise = input.orderValuePaise ?? null;
  let hasIneligibleItem = false;
  if (input.cartId) {
    const cart = await retrieveCartSnapshot(container, input.cartId);
    orderValuePaise = Math.max(0, cart.grand_total_paise - cart.cod_fee_paise);
    hasIneligibleItem = await cartContainsCodIneligibleItem(container, input.cartId);
  }

  let reason: CodReason | null = null;
  if (!network.serviceable) {
    reason = "pincode_unserviceable";
  } else if (!network.cod_available) {
    reason = "pincode_unserviceable";
  } else if (hasIneligibleItem) {
    reason = "cart_contains_ineligible_item";
  } else if (orderValuePaise !== null && orderValuePaise > capPaise) {
    reason = "over_cod_cap";
  }

  const cod: CodEligibility = {
    available: reason === null,
    fee_paise: feePaise,
    cap_paise: capPaise,
    reason,
  };

  return {
    pincode,
    serviceable: network.serviceable,
    city: network.city,
    state: network.state ?? stateNameForCode(network.state_code),
    state_code: network.state_code,
    eta_min_days: network.eta_min_days,
    eta_max_days: network.eta_max_days,
    cod,
  };
}
