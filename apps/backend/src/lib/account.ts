import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  CANCEL_REQUEST_REASONS,
  RETURN_REQUEST_REASONS,
  RETURN_REQUEST_REASON_VALUES,
  type AccountOrder,
  type ReturnRequestSummary,
  type ReturnPhotoUploadResponse,
} from "@klarone/shared";
import { CheckoutError } from "./api";
import { getPg, rowsOf } from "./pg";
import { lookupGuestOrder } from "./checkout";
import { presignR2Put } from "./r2";
import {
  sendPostPurchaseRequestEmail,
  sendVerificationEmail,
} from "./notifications";
import {
  readBearerToken,
  signEmailVerifyToken,
  signGuestLookupToken,
  verifyCustomerToken,
  verifyEmailVerifyToken,
  verifyGuestLookupToken,
} from "./auth-tokens";

export interface OrderAccess {
  kind: "customer" | "guest";
  customerId: string | null;
  orderId: string;
}

interface OrderAccessRow {
  id: string;
  customer_id: string | null;
  email: string | null;
  status: string | null;
  canceled_at: Date | string | null;
}

function normalizeDate(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry));
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map((entry) => String(entry)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

async function getOrderAccessRow(
  container: MedusaContainer,
  orderId: string
): Promise<OrderAccessRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<OrderAccessRow>(
    await pg.raw(
      `select id, customer_id, email, status, canceled_at from "order" where id = ? limit 1`,
      [orderId]
    )
  );
  return rows[0] ?? null;
}

/**
 * Resolves the caller's access to an order:
 * - customer bearer token: `order.customer_id` must equal the token's actor_id
 * - guest lookup token: `order_id` must match the signed token
 * Ownership failures are a generic 403; missing/invalid tokens are 401.
 */
export async function resolveOrderAccess(
  container: MedusaContainer,
  req: { headers?: Record<string, string | string[] | undefined> },
  orderId: string
): Promise<OrderAccess> {
  const token = readBearerToken(req);
  if (!token) {
    throw new CheckoutError("UNAUTHORIZED", "Please sign in to continue.");
  }
  const order = await getOrderAccessRow(container, orderId);

  const guestClaims = verifyGuestLookupToken(token);
  if (guestClaims) {
    if (guestClaims.order_id !== orderId) {
      throw new CheckoutError("FORBIDDEN", "You don't have access to this order.");
    }
    if (!order) {
      throw new CheckoutError("NOT_FOUND", "We couldn't find this order.");
    }
    return { kind: "guest", customerId: order.customer_id ?? null, orderId };
  }

  const customerClaims = verifyCustomerToken(token);
  if (!customerClaims) {
    throw new CheckoutError("UNAUTHORIZED", "Your session has expired. Please sign in again.");
  }
  if (!order) {
    throw new CheckoutError("NOT_FOUND", "We couldn't find this order.");
  }
  if (!order.customer_id || order.customer_id !== customerClaims.actor_id) {
    throw new CheckoutError("FORBIDDEN", "You don't have access to this order.");
  }
  return { kind: "customer", customerId: order.customer_id, orderId };
}

export async function requireCustomerToken(
  req: { headers?: Record<string, string | string[] | undefined> }
): Promise<{ customerId: string; token: string }> {
  const token = readBearerToken(req);
  if (!token) {
    throw new CheckoutError("UNAUTHORIZED", "Please sign in to continue.");
  }
  const claims = verifyCustomerToken(token);
  if (!claims) {
    throw new CheckoutError("UNAUTHORIZED", "Your session has expired. Please sign in again.");
  }
  return { customerId: String(claims.actor_id), token };
}

// ---------------------------------------------------------------------------
// Post-purchase request rows (`return_request`, with request_type distinguishing
// cancellation requests from returns)
// ---------------------------------------------------------------------------
export async function listRequestsForOrder(
  container: MedusaContainer,
  orderId: string,
  requestType?: "cancel" | "return"
): Promise<ReturnRequestSummary[]> {
  const pg = getPg(container);
  const rows = rowsOf<{
    id: string;
    order_id: string;
    request_type: string;
    reason_code: string;
    notes: string | null;
    photo_object_keys: unknown;
    status: string;
    decided_at: Date | string | null;
    created_at: Date | string;
    updated_at: Date | string;
  }>(
    requestType
      ? await pg.raw(
          `select id, order_id, request_type, reason_code, notes, photo_object_keys, status,
                  decided_at, created_at, updated_at
             from "return_request"
            where order_id = ? and request_type = ?
            order by created_at desc`,
          [orderId, requestType]
        )
      : await pg.raw(
          `select id, order_id, request_type, reason_code, notes, photo_object_keys, status,
                  decided_at, created_at, updated_at
             from "return_request"
            where order_id = ?
            order by created_at desc`,
          [orderId]
        )
  );
  return rows.map((row) => ({
    id: row.id,
    order_id: row.order_id,
    request_type: row.request_type === "cancel" ? "cancel" : "return",
    reason_code: row.reason_code,
    notes: row.notes ?? null,
    photo_object_keys: parseJsonArray(row.photo_object_keys),
    status: row.status as ReturnRequestSummary["status"],
    decided_at: normalizeDate(row.decided_at),
    created_at: normalizeDate(row.created_at) ?? new Date().toISOString(),
    updated_at: normalizeDate(row.updated_at) ?? new Date().toISOString(),
  }));
}

async function hasShippedFulfillment(
  container: MedusaContainer,
  orderId: string
): Promise<boolean> {
  const pg = getPg(container);
  const rows = rowsOf<{ count: string | number }>(
    await pg.raw(
      `select count(*)::int as count
         from "order_fulfillment" of
         join "fulfillment" f on f.id = of.fulfillment_id
        where of.order_id = ?
          and of.deleted_at is null
          and f.deleted_at is null
          and f.canceled_at is null
          and (f.shipped_at is not null or f.delivered_at is not null)`,
      [orderId]
    )
  );
  return Number(rows[0]?.count ?? 0) > 0;
}

function isConfirmedForReturn(summary: {
  payment_method: string;
  payment_status: string;
  cod_status: string | null;
}): boolean {
  if (summary.payment_method === "cod") {
    return ["confirmed", "shipped", "delivered", "remittance_pending", "settled"].includes(
      summary.cod_status ?? ""
    );
  }
  return ["captured", "paid", "authorized"].includes(summary.payment_status);
}

function evaluateOrderActions(
  summary: Awaited<ReturnType<typeof lookupGuestOrder>>,
  requests: ReturnRequestSummary[],
  shipped: boolean,
  canceledAt: Date | string | null
): { can_cancel: boolean; can_return: boolean } {
  const canceled = Boolean(canceledAt) || summary.status === "canceled";
  const hasOpenCancel = requests.some(
    (request) =>
      request.request_type === "cancel" &&
      ["requested", "approved"].includes(request.status)
  );
  const hasOpenReturn = requests.some(
    (request) =>
      request.request_type === "return" &&
      ["requested", "approved", "received"].includes(request.status)
  );
  const canCancel = !canceled && !shipped && !hasOpenCancel;
  const canReturn = !canceled && !hasOpenReturn && isConfirmedForReturn(summary);
  return { can_cancel: canCancel, can_return: canReturn };
}

export async function getAccountOrder(
  container: MedusaContainer,
  customerId: string,
  orderId: string
): Promise<AccountOrder> {
  const row = await getOrderAccessRow(container, orderId);
  if (!row || row.customer_id !== customerId) {
    throw new CheckoutError("FORBIDDEN", "You don't have access to this order.");
  }
  const email = String(row.email ?? "");
  if (!email) {
    throw new CheckoutError("NOT_FOUND", "We couldn't find this order.");
  }
  const summary = await lookupGuestOrder(container, { orderId, email });
  const requests = await listRequestsForOrder(container, orderId);
  const shipped = await hasShippedFulfillment(container, orderId);
  const actions = evaluateOrderActions(summary, requests, shipped, row.canceled_at);
  return { ...summary, return_requests: requests, ...actions };
}

export async function listAccountOrders(
  container: MedusaContainer,
  customerId: string,
  limit = 50
): Promise<AccountOrder[]> {
  const pg = getPg(container);
  const safeLimit = Math.min(100, Math.max(1, Math.floor(limit)));
  const rows = rowsOf<{ id: string }>(
    await pg.raw(
      `select id from "order"
        where customer_id = ? and deleted_at is null
        order by created_at desc
        limit ?`,
      [customerId, safeLimit]
    )
  );
  const orders = await Promise.all(
    rows.map(async (row) => {
      try {
        return await getAccountOrder(container, customerId, row.id);
      } catch (error) {
        console.error(`[account] failed to summarize order ${row.id}`, error);
        return null;
      }
    })
  );
  return orders.filter((order): order is AccountOrder => Boolean(order));
}

export async function createCancelRequest(
  container: MedusaContainer,
  access: OrderAccess,
  input: { reason: string; notes?: string | null }
): Promise<{ request_id: string; status: "requested" }> {
  const reason = String(input.reason ?? "").trim();
  if (!reason || reason.length > 120) {
    throw new CheckoutError("VALIDATION_ERROR", "Please tell us why you want to cancel this order.", {
      field: "reason",
    });
  }
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 1000) : null;
  const row = await getOrderAccessRow(container, access.orderId);
  if (!row) throw new CheckoutError("NOT_FOUND", "We couldn't find this order.");
  const hasShipped = await hasShippedFulfillment(container, access.orderId);
  if (row.canceled_at || row.status === "canceled") {
    throw new CheckoutError("CONFLICT", "This order has already been cancelled.", {
      reason: "already_cancelled",
    });
  }
  if (hasShipped) {
    throw new CheckoutError(
      "CONFLICT",
      "This order has already been dispatched. Please raise a return request instead.",
      { reason: "already_shipped" }
    );
  }
  const pg = getPg(container);
  const existing = rowsOf<{ id: string }>(
    await pg.raw(
      `select id from "return_request"
        where order_id = ? and request_type = 'cancel' and status in ('requested','approved')
        order by created_at desc limit 1`,
      [access.orderId]
    )
  );
  if (existing[0]) {
    throw new CheckoutError("CONFLICT", "A cancellation request is already open for this order.", {
      reason: "already_requested",
      request_id: existing[0].id,
    });
  }
  const id = `req_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  await pg.raw(
    `insert into "return_request"
       (id, order_id, customer_id, request_type, reason_code, notes, photo_object_keys, status, created_at, updated_at)
     values (?, ?, ?, 'cancel', ?, ?, '[]'::jsonb, 'requested', now(), now())`,
    [id, access.orderId, access.customerId ?? row.customer_id ?? null, reason, notes]
  );
  return { request_id: id, status: "requested" };
}

export async function createReturnRequest(
  container: MedusaContainer,
  customerId: string,
  orderId: string,
  input: { reason_code: string; notes?: string | null; photo_object_keys?: unknown }
): Promise<{ request_id: string; status: "requested" }> {
  const reason = String(input.reason_code ?? "").trim();
  if (!RETURN_REQUEST_REASON_VALUES.includes(reason as (typeof RETURN_REQUEST_REASON_VALUES)[number])) {
    throw new CheckoutError("VALIDATION_ERROR", "Please choose a valid return reason.", {
      field: "reason_code",
    });
  }
  const row = await getOrderAccessRow(container, orderId);
  if (!row || row.customer_id !== customerId) {
    throw new CheckoutError("FORBIDDEN", "You don't have access to this order.");
  }
  if (row.canceled_at || row.status === "canceled") {
    throw new CheckoutError("CONFLICT", "Cancelled orders cannot be returned.", {
      reason: "already_cancelled",
    });
  }
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 2000) : null;
  const rawKeys = Array.isArray(input.photo_object_keys) ? input.photo_object_keys : [];
  if (rawKeys.length > 5) {
    throw new CheckoutError("VALIDATION_ERROR", "You can attach up to 5 photos.", {
      field: "photo_object_keys",
    });
  }
  const photoKeys = rawKeys.map((value) => String(value ?? "").trim());
  for (const key of photoKeys) {
    if (
      !key ||
      key.length > 240 ||
      !key.startsWith(`returns/${orderId}/`) ||
      !/^[A-Za-z0-9._/-]+$/.test(key)
    ) {
      throw new CheckoutError("VALIDATION_ERROR", "One of the attached photos is invalid.", {
        field: "photo_object_keys",
      });
    }
  }
  if (!row.email) {
    throw new CheckoutError("UNPROCESSABLE", "This order is not eligible for a return request.");
  }
  const summary = await lookupGuestOrder(container, { orderId, email: row.email });
  if (!isConfirmedForReturn(summary)) {
    throw new CheckoutError(
      "CONFLICT",
      "A return request can be raised once your order is confirmed.",
      { reason: "not_confirmed" }
    );
  }
  const pg = getPg(container);
  const existing = rowsOf<{ id: string }>(
    await pg.raw(
      `select id from "return_request"
        where order_id = ? and request_type = 'return'
          and status in ('requested','approved','received')
        order by created_at desc limit 1`,
      [orderId]
    )
  );
  if (existing[0]) {
    throw new CheckoutError("CONFLICT", "A return request is already open for this order.", {
      reason: "already_requested",
      request_id: existing[0].id,
    });
  }
  const id = `req_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  await pg.raw(
    `insert into "return_request"
       (id, order_id, customer_id, request_type, reason_code, notes, photo_object_keys, status, created_at, updated_at)
     values (?, ?, ?, 'return', ?, ?, ?::jsonb, 'requested', now(), now())`,
    [id, orderId, customerId, reason, notes, JSON.stringify(photoKeys)]
  );
  return { request_id: id, status: "requested" };
}

// ---------------------------------------------------------------------------
// Return photo upload (presigned R2 PUT, OD-A06 provisional)
// ---------------------------------------------------------------------------
const RETURN_PHOTO_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export async function createReturnPhotoUpload(
  container: MedusaContainer,
  customerId: string,
  orderId: string,
  input: { content_type?: string }
): Promise<ReturnPhotoUploadResponse> {
  const row = await getOrderAccessRow(container, orderId);
  if (!row || row.customer_id !== customerId) {
    throw new CheckoutError("FORBIDDEN", "You don't have access to this order.");
  }
  const contentType = String(input.content_type ?? "").trim().toLowerCase();
  const ext = RETURN_PHOTO_TYPES[contentType];
  if (!ext) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "Photos must be JPEG, PNG, or WebP images.",
      { field: "content_type" }
    );
  }
  const key = `returns/${orderId}/${randomUUID().replace(/-/g, "")}.${ext}`;
  try {
    const signed = presignR2Put(key, contentType, 600);
    return { upload_url: signed.url, object_key: key, expires_at: signed.expiresAt };
  } catch (error) {
    if (error instanceof Error && error.message === "R2_NOT_CONFIGURED") {
      throw new CheckoutError(
        "SERVICE_UNAVAILABLE",
        "Photo uploads are temporarily unavailable. You can submit the request without photos."
      );
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Email verification (stateless signed link; Medusa core verification hooks are
// not enabled in 2.25 by default, so registration sends this link instead)
// ---------------------------------------------------------------------------
function storefrontBaseUrl(): string {
  const raw =
    process.env.KLARONE_STOREFRONT_URL ||
    process.env.STORE_URL ||
    process.env.STOREFRONT_URL ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

interface CustomerRow {
  id: string;
  email: string;
  first_name: string | null;
  metadata: unknown;
}

async function getCustomerRow(
  container: MedusaContainer,
  customerId: string
): Promise<CustomerRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<CustomerRow>(
    await pg.raw(
      `select id, email, first_name, metadata from "customer" where id = ? and deleted_at is null limit 1`,
      [customerId]
    )
  );
  return rows[0] ?? null;
}

export interface AccountProfileRow {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  email_verified: boolean;
  created_at: string | null;
}

/** Customer profile shape for the account area (no auth secrets). */
export async function getAccountProfileRow(
  container: MedusaContainer,
  customerId: string
): Promise<AccountProfileRow> {
  const pg = getPg(container);
  const rows = rowsOf<{
    id: string;
    email: string;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
    metadata: unknown;
    created_at: Date | string | null;
  }>(
    await pg.raw(
      `select id, email, first_name, last_name, phone, metadata, created_at
         from "customer" where id = ? and deleted_at is null limit 1`,
      [customerId]
    )
  );
  const row = rows[0];
  if (!row) {
    throw new CheckoutError("UNAUTHORIZED", "Your session has expired. Please sign in again.");
  }
  return {
    id: row.id,
    email: row.email,
    first_name: row.first_name ?? null,
    last_name: row.last_name ?? null,
    phone: row.phone ?? null,
    email_verified: Boolean(parseJsonObject(row.metadata).email_verified),
    created_at: normalizeDate(row.created_at),
  };
}

export async function isCustomerEmailVerified(
  container: MedusaContainer,
  customerId: string
): Promise<boolean> {
  const customer = await getCustomerRow(container, customerId);
  if (!customer) return false;
  return Boolean(parseJsonObject(customer.metadata).email_verified);
}

export async function requestEmailVerification(
  container: MedusaContainer,
  customerId: string
): Promise<{ already_verified: boolean; sent: boolean }> {
  const customer = await getCustomerRow(container, customerId);
  if (!customer) {
    throw new CheckoutError("NOT_FOUND", "We couldn't find your account.");
  }
  if (Boolean(parseJsonObject(customer.metadata).email_verified)) {
    return { already_verified: true, sent: false };
  }
  if (!customer.email) {
    throw new CheckoutError("UNPROCESSABLE", "Your account has no email address.");
  }
  const token = signEmailVerifyToken(customer.id, customer.email);
  const url = `${storefrontBaseUrl()}/account/verify-email?token=${encodeURIComponent(token)}`;
  const sent = await sendVerificationEmail(container, {
    customerId: customer.id,
    email: customer.email,
    firstName: customer.first_name ?? "",
    url,
  });
  return { already_verified: false, sent };
}

export async function confirmEmailVerification(
  container: MedusaContainer,
  token: string
): Promise<{ customer_id: string; email: string; verified: true }> {
  const claims = verifyEmailVerifyToken(token);
  if (!claims) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "This verification link is invalid or has expired. Please request a new one.",
      { reason: "invalid_or_expired" }
    );
  }
  const customer = await getCustomerRow(container, claims.customer_id);
  if (!customer || String(customer.email ?? "").toLowerCase() !== claims.email) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "This verification link is no longer valid. Please request a new one.",
      { reason: "invalid_or_expired" }
    );
  }
  const pg = getPg(container);
  const verifiedPayload = JSON.stringify({
    email_verified: true,
    email_verified_at: new Date().toISOString(),
  });
  await pg.raw(
    `update "customer"
        set metadata = coalesce(metadata, '{}'::jsonb) || ?::jsonb,
            updated_at = now()
      where id = ?`,
    [verifiedPayload, customer.id]
  );
  return { customer_id: customer.id, email: customer.email, verified: true };
}

// ---------------------------------------------------------------------------
// Request acknowledgement email
// ---------------------------------------------------------------------------
export async function notifyPostPurchaseRequest(
  container: MedusaContainer,
  input: {
    orderId: string;
    requestId: string;
    requestType: "cancel" | "return";
    reasonCode: string;
    notes?: string | null;
  }
): Promise<void> {
  try {
    const pg = getPg(container);
    const rows = rowsOf<{ email: string | null; display_id: number | null }>(
      await pg.raw(`select email, display_id from "order" where id = ? limit 1`, [input.orderId])
    );
    const row = rows[0];
    const email = String(row?.email ?? "").trim();
    if (!email) return;
    const options =
      input.requestType === "cancel" ? CANCEL_REQUEST_REASONS : RETURN_REQUEST_REASONS;
    const reasonLabel =
      options.find((option) => option.value === input.reasonCode)?.label ?? input.reasonCode;
    await sendPostPurchaseRequestEmail(container, {
      orderId: input.orderId,
      displayId: row?.display_id ?? null,
      email,
      requestId: input.requestId,
      requestType: input.requestType,
      reasonLabel,
      notes: input.notes ?? null,
    });
  } catch (error) {
    console.error("[account] request acknowledgement email failed", error);
  }
}

export { signGuestLookupToken };
