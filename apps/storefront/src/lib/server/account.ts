import "server-only";
import type {
  AccountAddress,
  AccountAddressInput,
  AccountOrder,
  AccountOrdersResponse,
  InvoiceLinkResponse,
  RequestCreatedResponse,
  ReturnPhotoUploadResponse,
} from "@klarone/shared";
import { backendRequest } from "./http";
import { authHeaders } from "./auth";
import { BffError, backendErrorFrom, readJsonSafe } from "./errors";

interface RawAddress {
  id?: unknown;
  address_name?: unknown;
  first_name?: unknown;
  last_name?: unknown;
  company?: unknown;
  address_1?: unknown;
  address_2?: unknown;
  city?: unknown;
  province?: unknown;
  postal_code?: unknown;
  country_code?: unknown;
  phone?: unknown;
  is_default_shipping?: unknown;
  is_default_billing?: unknown;
}

function nullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function normalizeAddress(raw: RawAddress): AccountAddress {
  return {
    id: String(raw.id ?? ""),
    address_name: nullableString(raw.address_name),
    first_name: nullableString(raw.first_name),
    last_name: nullableString(raw.last_name),
    company: nullableString(raw.company),
    address_1: typeof raw.address_1 === "string" ? raw.address_1 : "",
    address_2: nullableString(raw.address_2),
    city: typeof raw.city === "string" ? raw.city : "",
    province: nullableString(raw.province),
    postal_code: typeof raw.postal_code === "string" ? raw.postal_code : "",
    country_code: nullableString(raw.country_code)?.toLowerCase() ?? "in",
    phone: nullableString(raw.phone),
    is_default_shipping: Boolean(raw.is_default_shipping),
    is_default_billing: Boolean(raw.is_default_billing),
  };
}

function addressesFromCustomerPayload(data: unknown): AccountAddress[] | null {
  if (!data || typeof data !== "object") return null;
  const customer = (data as { customer?: unknown }).customer;
  if (!customer || typeof customer !== "object") return null;
  const addresses = (customer as { addresses?: unknown }).addresses;
  if (!Array.isArray(addresses)) return null;
  return addresses.map((entry) => normalizeAddress(entry as RawAddress));
}

/**
 * Validates and normalizes an address payload for Medusa's `/store/customers/me/addresses`
 * routes. All fields are required on create; updates accept partial fields.
 */
export function parseAddressInput(
  body: Record<string, unknown> | null,
  mode: "create" | "update"
): Record<string, unknown> {
  if (!body) {
    throw new BffError("VALIDATION_ERROR", "Address details are required.");
  }
  const required = mode === "create";
  const fields: string[] = [];
  const getString = (key: string): string | undefined => {
    if (!(key in body)) return undefined;
    return typeof body[key] === "string" ? (body[key] as string).trim() : "";
  };

  const requiredKeys = [
    "first_name",
    "address_1",
    "city",
    "province",
    "postal_code",
  ] as const;
  for (const key of requiredKeys) {
    const value = getString(key);
    if (required && !value) fields.push(key);
    if (!required && value !== undefined && !value) fields.push(key);
  }

  const first_name = getString("first_name");
  const last_name = getString("last_name");
  const address_1 = getString("address_1");
  const city = getString("city");
  const province = getString("province");
  const postal_code = getString("postal_code");
  const country_code = (getString("country_code") ?? "in").toLowerCase();
  const phone = getString("phone");
  const address_name = getString("address_name");
  const company = getString("company");
  const address_2 = getString("address_2");

  if (postal_code && !/^[1-9][0-9]{5}$/.test(postal_code)) {
    if (!fields.includes("postal_code")) fields.push("postal_code");
  }
  if (phone && !/^[6-9][0-9]{9}$/.test(phone)) {
    if (!fields.includes("phone")) fields.push("phone");
  }
  if (country_code && country_code !== "in") {
    if (!fields.includes("country_code")) fields.push("country_code");
  }
  if (fields.length > 0) {
    throw new BffError("VALIDATION_ERROR", "Please check the highlighted address fields.", {
      details: { fields },
    });
  }

  const payload: Record<string, unknown> = {};
  if (mode === "create" || first_name !== undefined) payload.first_name = first_name;
  if (mode === "create" || last_name !== undefined) payload.last_name = last_name || null;
  if (mode === "create" || address_1 !== undefined) payload.address_1 = address_1;
  if (mode === "create" || city !== undefined) payload.city = city;
  if (mode === "create" || province !== undefined) payload.province = province;
  if (mode === "create" || postal_code !== undefined) payload.postal_code = postal_code;
  if (mode === "create" || country_code !== undefined) payload.country_code = country_code;
  if (mode === "create" || phone !== undefined) payload.phone = phone || null;
  if (mode === "create" || address_name !== undefined) payload.address_name = address_name || null;
  if (mode === "create" || company !== undefined) payload.company = company || null;
  if (mode === "create" || address_2 !== undefined) payload.address_2 = address_2 || null;
  if (typeof body.is_default_shipping === "boolean") {
    payload.is_default_shipping = body.is_default_shipping;
  }
  if (typeof body.is_default_billing === "boolean") {
    payload.is_default_billing = body.is_default_billing;
  }
  return payload;
}

export async function listAddresses(token: string): Promise<AccountAddress[]> {
  const res = await backendRequest("/store/customers/me/addresses?limit=100", {
    method: "GET",
    headers: authHeaders(token),
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(res, data, "We couldn't load your addresses. Please try again.", {
      401: "Your session has expired. Please sign in again.",
    });
  }
  const addresses = (data as { addresses?: unknown } | null)?.addresses;
  if (!Array.isArray(addresses)) return [];
  return addresses.map((entry) => normalizeAddress(entry as RawAddress));
}

export async function createAddress(token: string, body: Record<string, unknown> | null): Promise<AccountAddress[]> {
  const payload = parseAddressInput(body, "create");
  const res = await backendRequest("/store/customers/me/addresses", {
    method: "POST",
    headers: authHeaders(token),
    body: payload,
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(res, data, "We couldn't save that address. Please try again.", {
      401: "Your session has expired. Please sign in again.",
    });
  }
  return addressesFromCustomerPayload(data) ?? listAddresses(token);
}

export async function updateAddress(
  token: string,
  addressId: string,
  body: Record<string, unknown> | null
): Promise<AccountAddress[]> {
  const payload = parseAddressInput(body, "update");
  const res = await backendRequest(
    `/store/customers/me/addresses/${encodeURIComponent(addressId)}`,
    {
      method: "POST",
      headers: authHeaders(token),
      body: payload,
    }
  );
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(res, data, "We couldn't update that address. Please try again.", {
      401: "Your session has expired. Please sign in again.",
      404: "We couldn't find that address.",
    });
  }
  return addressesFromCustomerPayload(data) ?? listAddresses(token);
}

export async function deleteAddress(token: string, addressId: string): Promise<AccountAddress[]> {
  const res = await backendRequest(
    `/store/customers/me/addresses/${encodeURIComponent(addressId)}`,
    {
      method: "DELETE",
      headers: authHeaders(token),
    }
  );
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(res, data, "We couldn't remove that address. Please try again.", {
      401: "Your session has expired. Please sign in again.",
      404: "We couldn't find that address.",
    });
  }
  return listAddresses(token);
}

// ---------------------------------------------------------------------------
// Orders, returns, uploads, invoices (internal store routes with the customer token)
// ---------------------------------------------------------------------------
async function internalJson<T>(
  path: string,
  token: string,
  options: { method?: string; body?: unknown; fallback: string; overrides?: Partial<Record<number, string>> } = {
    fallback: "Something went wrong. Please try again.",
  }
): Promise<T> {
  const res = await backendRequest(path, {
    method: options.method ?? "GET",
    internal: true,
    headers: authHeaders(token),
    body: options.body,
  });
  const data = await readJsonSafe(res);
  if (!res.ok) {
    throw backendErrorFrom(
      res,
      data,
      options.fallback,
      options.overrides ?? { 401: "Your session has expired. Please sign in again." }
    );
  }
  return data as T;
}

export function getAccountOrders(token: string): Promise<AccountOrdersResponse> {
  return internalJson<AccountOrdersResponse>("/store/account/orders", token, {
    fallback: "We couldn't load your orders. Please try again.",
  });
}

export function getAccountOrder(token: string, orderId: string): Promise<AccountOrder> {
  return internalJson<AccountOrder>(
    `/store/account/orders/${encodeURIComponent(orderId)}`,
    token,
    {
      fallback: "We couldn't load that order. Please try again.",
      overrides: {
        401: "Your session has expired. Please sign in again.",
        403: "You don't have access to this order.",
        404: "We couldn't find that order.",
      },
    }
  );
}

export function createReturnRequest(
  token: string,
  orderId: string,
  body: Record<string, unknown> | null
): Promise<RequestCreatedResponse> {
  const payload: Record<string, unknown> = {};
  if (body && typeof body.reason_code === "string") payload.reason_code = body.reason_code;
  if (body && typeof body.notes === "string") payload.notes = body.notes;
  if (body && Array.isArray(body.photo_object_keys)) {
    payload.photo_object_keys = body.photo_object_keys;
  }
  return internalJson<RequestCreatedResponse>(
    `/store/orders/${encodeURIComponent(orderId)}/return-request`,
    token,
    {
      method: "POST",
      body: payload,
      fallback: "We couldn't submit your return request. Please try again.",
    }
  );
}

export function createReturnPhotoUpload(
  token: string,
  orderId: string,
  contentType: string
): Promise<ReturnPhotoUploadResponse> {
  return internalJson<ReturnPhotoUploadResponse>("/store/uploads/return-photo", token, {
    method: "POST",
    body: { order_id: orderId, content_type: contentType },
    fallback: "We couldn't prepare that photo upload. Please try again.",
  });
}

export function getInvoiceLink(token: string, orderId: string): Promise<InvoiceLinkResponse> {
  return internalJson<InvoiceLinkResponse>(
    `/store/orders/${encodeURIComponent(orderId)}/invoice`,
    token,
    {
      fallback: "We couldn't load your invoice. Please try again.",
      overrides: {
        401: "Your session has expired. Please sign in again.",
        403: "You don't have access to this order.",
        404: "Your GST invoice isn't available yet. It will appear here as soon as it is issued.",
      },
    }
  );
}

export type { AccountAddressInput };
