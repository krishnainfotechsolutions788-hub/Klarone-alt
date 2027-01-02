import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  createOrderFulfillmentWorkflow,
  markOrderFulfillmentAsDeliveredWorkflow,
} from "@medusajs/medusa/core-flows";
import { CheckoutError } from "./api";
import { getCheckoutConfig } from "./checkout-config";
import { getPg, rowsOf } from "./pg";
import { retrieveOrderGraph } from "./cart";
import { getAdminOrderRow, getOrderOpsRecord, isOrderCanceled } from "./ops";
import { sendShipmentUpdateEmail } from "./notifications";

const SHIPROCKET_BASE = "https://apiv2.shiprocket.in/v1/external";

export interface ShipmentRecord {
  shipment_id: string;
  awb: string;
  courier: string;
  label_url: string | null;
  tracking_url: string | null;
  status: string;
  mock: boolean;
  fulfillment_id: string | null;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

async function shiprocketFetch(
  path: string,
  options: { method?: string; token?: string; body?: unknown; timeoutMs?: number } = {}
): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15_000);
  try {
    const response = await fetch(`${SHIPROCKET_BASE}${path}`, {
      method: options.method ?? "GET",
      headers: {
        "content-type": "application/json",
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!response.ok) {
      throw new Error(`SHIPROCKET_HTTP_${response.status}: ${parsed?.message ?? text.slice(0, 200)}`);
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

async function getShiprocketToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now()) return cachedToken.token;
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD?.trim();
  if (!email || !password) throw new Error("SHIPROCKET_NOT_CONFIGURED");
  const result = await shiprocketFetch("/auth/login", {
    method: "POST",
    body: { email, password },
  });
  const token = String(result?.token ?? "");
  if (!token) throw new Error("SHIPROCKET_AUTH_FAILED");
  cachedToken = { token, expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
  return token;
}

function mockShipmentFor(orderId: string): ShipmentRecord {
  const digest = createHash("sha256").update(`shiprocket:${orderId}`).digest("hex");
  const shipmentId = `mock_ship_${digest.slice(0, 10)}`;
  const awb = `MOCKAWB${digest.slice(0, 10).toUpperCase()}`;
  return {
    shipment_id: shipmentId,
    awb,
    courier: "Klarone Express (mock)",
    label_url: `https://mock.shiprocket.in/labels/${shipmentId}.pdf`,
    tracking_url: `https://mock.shiprocket.in/track/${awb}`,
    status: "shipped",
    mock: true,
    fulfillment_id: null,
  };
}

async function createLiveShipment(
  orderId: string,
  order: any,
  ops: { cod_amount_due_paise?: number } | null
): Promise<Omit<ShipmentRecord, "fulfillment_id" | "status">> {
  const token = await getShiprocketToken();
  const address = order.shipping_address ?? {};
  const items = (order.items ?? []).map((item: any) => ({
    name: String(item.title ?? "Refurbished laptop").slice(0, 120),
    sku: String(item.variant_id ?? item.id ?? "SKU").slice(0, 80),
    units: Math.max(1, Number(item.quantity ?? 1)),
    selling_price: Math.max(0, Math.round(Number(item.unit_price ?? 0))),
    discount: 0,
    tax: 0,
    hsn: 8471,
    product_category: "Refurbished laptop",
  }));
  const paymentMethod = ops ? "COD" : "Prepaid";
  const subTotal = Math.max(0, Math.round(Number(order.subtotal ?? order.total ?? 0)));
  const orderDate = new Date().toISOString().slice(0, 16).replace("T", " ");
  const payload = {
    order_id: orderId,
    order_date: orderDate,
    pickup_location: process.env.SHIPROCKET_PICKUP_LOCATION?.trim() || "Primary",
    channel_id: "",
    comment: "Klarone order",
    billing_customer_name: String(address.first_name ?? order.shipping_address?.name ?? "Customer"),
    billing_last_name: String(address.last_name ?? ""),
    billing_address: String(address.address_1 ?? ""),
    billing_address_2: String(address.address_2 ?? ""),
    billing_city: String(address.city ?? ""),
    billing_pincode: String(address.postal_code ?? ""),
    billing_state: String(address.province ?? ""),
    billing_country: "India",
    billing_email: String(order.email ?? ""),
    billing_phone: String(address.phone ?? ""),
    shipping_is_billing: true,
    order_items: items,
    payment_method: paymentMethod,
    shipping_charges: Math.round(Number(order.shipping_total ?? 0)),
    giftwrap_charges: 0,
    transaction_charges: 0,
    total_discount: Math.round(Number(order.discount_total ?? 0)),
    sub_total: subTotal,
    length: 35,
    width: 30,
    height: 6,
    weight: 2.2,
  };
  const created = await shiprocketFetch("/orders/create/adhoc", {
    method: "POST",
    token,
    body: payload,
  });
  const shipmentId = String(created?.shipment_id ?? created?.data?.shipment_id ?? "");
  if (!shipmentId) throw new Error("SHIPROCKET_CREATE_FAILED");
  let awb = String(created?.awb_code ?? created?.data?.awb_code ?? "");
  let courier = String(created?.courier_name ?? created?.data?.courier_name ?? "");
  if (!awb) {
    try {
      const assigned = await shiprocketFetch("/courier/assign/awb", {
        method: "POST",
        token,
        body: { shipment_id: shipmentId },
      });
      awb = String(assigned?.response?.data?.awb_code ?? assigned?.awb_code ?? "");
      courier = String(
        assigned?.response?.data?.courier_name ?? assigned?.courier_name ?? courier
      );
    } catch (error) {
      console.warn(`[shiprocket] AWB assignment pending for ${shipmentId}`, error);
    }
  }
  return {
    shipment_id: shipmentId,
    awb: awb || `PENDING-${shipmentId}`,
    courier: courier || "Shiprocket",
    label_url: created?.label_url ?? null,
    tracking_url: awb ? `https://shiprocket.co/tracking/${awb}` : null,
    mock: false,
  };
}

export async function createShipmentForOrder(
  container: MedusaContainer,
  input: {
    orderId: string;
    actorUserId: string | null;
    extra?: Record<string, unknown>;
  }
): Promise<ShipmentRecord & { order_id: string }> {
  const pg = getPg(container);
  const orderId = String(input.orderId ?? "").trim();
  const base = await getAdminOrderRow(container, orderId);
  if (!base) throw new CheckoutError("NOT_FOUND", "Order not found.");
  if (isOrderCanceled(base)) {
    throw new CheckoutError("CONFLICT", "Cancelled orders cannot be shipped.", {
      reason: "order_cancelled",
    });
  }
  const ops = await getOrderOpsRecord(container, orderId);
  const paymentMethod = ops?.payment_method ?? "prepaid";
  if (paymentMethod === "cod") {
    if (ops?.cod_status === "pending_confirmation") {
      throw new CheckoutError("CONFLICT", "Confirm the COD order before creating a shipment.", {
        reason: "cod_not_confirmed",
      });
    }
    if (!["confirmed", "shipped", "delivered"].includes(ops?.cod_status ?? "")) {
      throw new CheckoutError("CONFLICT", "This COD order cannot be shipped in its current state.", {
        reason: "cod_status_invalid",
        cod_status: ops?.cod_status ?? null,
      });
    }
  }
  const existing = rowsOf<{
    id: string;
    shiprocket_shipment_id: string | null;
    awb: string | null;
    courier: string | null;
  }>(
    await pg.raw(
      `select id, shiprocket_shipment_id, awb, courier
         from "shipment_event"
        where order_id = ? and status in ('shipped','in_transit','out_for_delivery','delivered')
        order by event_at desc limit 1`,
      [orderId]
    )
  );
  if (existing[0]) {
    throw new CheckoutError("CONFLICT", "A shipment has already been created for this order.", {
      reason: "shipment_already_exists",
      shipment_id: existing[0].shiprocket_shipment_id,
      awb: existing[0].awb,
    });
  }

  const graph = await retrieveOrderGraph(container, orderId);
  if (!graph || !(graph.items ?? []).length) {
    throw new CheckoutError("UNPROCESSABLE", "The order has no items to ship.", {
      reason: "no_items",
    });
  }

  const config = getCheckoutConfig();
  let shipment: Omit<ShipmentRecord, "fulfillment_id" | "status">;
  if (config.shiprocketMock) {
    shipment = mockShipmentFor(orderId);
  } else {
    try {
      shipment = await createLiveShipment(orderId, graph, ops);
    } catch (error) {
      console.error(`[shiprocket] create shipment failed order=${orderId}`, error);
      if (error instanceof CheckoutError) throw error;
      throw new CheckoutError("SERVICE_UNAVAILABLE", "Shiprocket could not create the shipment.", {
        reason: "shiprocket_error",
      });
    }
  }

  const items = (graph.items ?? [])
    .filter((item: any) => Number(item.quantity ?? 0) > 0)
    // Medusa fulfillment requires either all lines to require shipping or none.
    // The COD fee line is a custom-price line with requires_shipping=false, so
    // only ship physical laptop lines.
    .filter(
      (item: any) =>
        item.requires_shipping !== false && item.metadata?.klarone_line !== "cod_fee"
    )
    .map((item: any) => ({ id: item.id, quantity: Number(item.quantity) }));
  if (items.length === 0) {
    throw new CheckoutError("UNPROCESSABLE", "The order has no shippable items.", {
      reason: "no_shippable_items",
    });
  }
  let fulfillmentId: string | null = null;
  try {
    const { result } = await createOrderFulfillmentWorkflow(container).run({
      input: {
        order_id: orderId,
        items,
        labels: [
          {
            tracking_number: shipment.awb,
            tracking_url: shipment.tracking_url ?? "",
            label_url: shipment.label_url ?? "",
          },
        ],
        metadata: {
          shiprocket_shipment_id: shipment.shipment_id,
          shiprocket_awb: shipment.awb,
          shiprocket_courier: shipment.courier,
          shiprocket_mock: shipment.mock,
        },
        no_notification: true,
        created_by: input.actorUserId ?? undefined,
      },
    });
    fulfillmentId = (result as any)?.id ?? null;
  } catch (error: any) {
    console.error(`[shiprocket] medusa fulfillment failed order=${orderId}`, error);
    throw new CheckoutError("SERVICE_UNAVAILABLE", "The order fulfillment could not be created.", {
      details: { reason: "fulfillment_failed", message: String(error?.message ?? error).slice(0, 200) },
    });
  }

  if (fulfillmentId) {
    await pg
      .raw(
        `update "fulfillment"
            set shipped_at = coalesce(shipped_at, now()), updated_at = now(),
                metadata = coalesce(metadata, '{}'::jsonb) || ?::jsonb
          where id = ?`,
        [
          JSON.stringify({
            shiprocket_shipment_id: shipment.shipment_id,
            shiprocket_awb: shipment.awb,
            shiprocket_courier: shipment.courier,
          }),
          fulfillmentId,
        ]
      )
      .catch(() => undefined);
  }

  const eventId = `shpe_${createHash("sha256").update(`${orderId}:${shipment.shipment_id}:created`).digest("hex").slice(0, 24)}`;
  await pg.raw(
    `insert into "shipment_event"
       (id, order_id, fulfillment_id, shiprocket_shipment_id, awb, courier, status, event_at, payload)
     values (?, ?, ?, ?, ?, ?, 'shipped', now(), ?::jsonb)
     on conflict (id) do nothing`,
    [
      eventId,
      orderId,
      fulfillmentId,
      shipment.shipment_id,
      shipment.awb,
      shipment.courier,
      JSON.stringify({ source: "shipment_created", mock: shipment.mock, extra: input.extra ?? null }),
    ]
  );

  if (paymentMethod === "cod") {
    await pg.raw(
      `update "order_operations"
          set cod_status = 'shipped', updated_at = now()
        where order_id = ? and cod_status in ('confirmed','pending_confirmation')`,
      [orderId]
    );
  }

  if (base.email) {
    await sendShipmentUpdateEmail(container, {
      orderId,
      displayId: base.display_id,
      email: base.email,
      template: "order_shipped",
      courier: shipment.courier,
      awb: shipment.awb,
      trackingUrl: shipment.tracking_url,
    }).catch(() => false);
  }

  return {
    order_id: orderId,
    ...shipment,
    status: "shipped",
    fulfillment_id: fulfillmentId,
  };
}

// ---------------------------------------------------------------------------
// Webhook verification + tracking processing
// ---------------------------------------------------------------------------

function safeEqual(expected: string, provided: string): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function verifyShiprocketToken(input: {
  headers: Record<string, unknown>;
  query?: Record<string, unknown>;
  rawBody?: Buffer;
}): boolean {
  const expected = process.env.SHIPROCKET_WEBHOOK_TOKEN?.trim() ?? "";
  // Fail closed when the shared token is not configured (exit criteria: invalid signature rejected).
  if (!expected) return false;
  const header = (name: string) => {
    const value = input.headers[name.toLowerCase()];
    const first = Array.isArray(value) ? value[0] : value;
    return typeof first === "string" ? first.trim() : "";
  };
  const provided = header("x-shiprocket-token") || header("x-api-key");
  const queryToken =
    typeof input.query?.token === "string" ? String(input.query.token).trim() : "";
  if (provided && safeEqual(expected, provided)) return true;
  if (queryToken && safeEqual(expected, queryToken)) return true;
  const signature = header("x-shiprocket-signature");
  if (signature && input.rawBody) {
    const expectedSig = createHash("sha256").update(input.rawBody).digest("hex");
    const hmac = createHmac("sha256", expected).update(input.rawBody).digest("hex");
    if (safeEqual(expectedSig, signature) || safeEqual(hmac, signature)) return true;
  }
  return false;
}

export function normalizeShiprocketStatus(raw: unknown): string | null {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text) return null;
  if (text.includes("rto") || text.includes("return to origin") || text.includes("returned")) {
    return "rto";
  }
  if (text.includes("cancel")) return "cancelled";
  if (text === "delivered" || text.includes("delivered")) return "delivered";
  if (text === "out for delivery" || text.includes("out_for_delivery") || text.includes("ofd")) {
    return "out_for_delivery";
  }
  if (text.includes("in transit") || text.includes("in_transit") || text.includes("transit") || text.includes("reached")) {
    return "in_transit";
  }
  if (
    text.includes("ship") ||
    text.includes("pickup") ||
    text.includes("manifest") ||
    text.includes("label") ||
    text.includes("awb")
  ) {
    return "shipped";
  }
  return null;
}

async function resolveOrderIdForWebhook(
  container: MedusaContainer,
  payload: any
): Promise<string | null> {
  const pg = getPg(container);
  const candidates = [
    payload?.order_id,
    payload?.channel_order_id,
    payload?.orderId,
    payload?.data?.order_id,
  ]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => String(value).trim());
  for (const candidate of candidates) {
    const rows = rowsOf<{ id: string }>(
      await pg.raw(`select id from "order" where id = ? limit 1`, [candidate])
    );
    if (rows[0]) return rows[0].id;
  }
  const shipmentId = payload?.shipment_id ?? payload?.data?.shipment_id;
  const awb = payload?.awb ?? payload?.data?.awb;
  if (shipmentId) {
    const rows = rowsOf<{ order_id: string }>(
      await pg.raw(
        `select order_id from "shipment_event" where shiprocket_shipment_id = ? order by event_at desc limit 1`,
        [String(shipmentId)]
      )
    );
    if (rows[0]) return rows[0].order_id;
  }
  if (awb) {
    const rows = rowsOf<{ order_id: string }>(
      await pg.raw(
        `select order_id from "shipment_event" where awb = ? order by event_at desc limit 1`,
        [String(awb)]
      )
    );
    if (rows[0]) return rows[0].order_id;
  }
  return null;
}

export async function processShiprocketTracking(
  container: MedusaContainer,
  input: { payload: any; eventName: string | null }
): Promise<{
  processed: boolean;
  order_id: string | null;
  status: string | null;
  email_sent: boolean;
  reason?: string;
}> {
  const pg = getPg(container);
  const payload = input.payload ?? {};
  const data = payload.data && typeof payload.data === "object" ? payload.data : payload;
  const rawStatus =
    data.current_status ??
    data.shipment_status ??
    data.status ??
    payload.current_status ??
    payload.status ??
    payload.event;
  const status = normalizeShiprocketStatus(rawStatus);
  if (!status) {
    return { processed: false, order_id: null, status: null, email_sent: false, reason: "unknown_status" };
  }
  const orderId = await resolveOrderIdForWebhook(container, payload);
  if (!orderId) {
    return { processed: false, order_id: null, status, email_sent: false, reason: "order_not_found" };
  }
  const order = await getAdminOrderRow(container, orderId);
  if (!order) {
    return { processed: false, order_id: null, status, email_sent: false, reason: "order_not_found" };
  }
  const shipmentId = String(data.shipment_id ?? payload.shipment_id ?? "") || null;
  const awb = String(data.awb ?? payload.awb ?? "") || null;
  const courier = String(data.courier_name ?? data.courier ?? payload.courier_name ?? "") || null;
  const eventAtRaw = data.event_time ?? data.updated_at ?? payload.event_time ?? payload.timestamp;
  const eventAtDate = eventAtRaw ? new Date(eventAtRaw) : new Date();
  const eventAt = Number.isNaN(eventAtDate.getTime()) ? new Date() : eventAtDate;
  const eventId = `shpe_${createHash("sha256")
    .update(`${orderId}:${status}:${shipmentId ?? awb ?? ""}:${eventAt.toISOString()}`)
    .digest("hex")
    .slice(0, 24)}`;
  await pg.raw(
    `insert into "shipment_event"
       (id, order_id, fulfillment_id, shiprocket_shipment_id, awb, courier, status, event_at, payload)
     values (?, ?, null, ?, ?, ?, ?, ?, ?::jsonb)
     on conflict (id) do nothing`,
    [eventId, orderId, shipmentId, awb, courier, status, eventAt, JSON.stringify(payload ?? {})]
  );

  const ops = await getOrderOpsRecord(container, orderId);
  const isCod = ops?.payment_method === "cod";
  let emailSent = false;

  if (status === "shipped" || status === "in_transit" || status === "out_for_delivery") {
    if (isCod && ops && ["confirmed", "pending_confirmation"].includes(ops.cod_status)) {
      await pg.raw(
        `update "order_operations" set cod_status = 'shipped', updated_at = now() where order_id = ?`,
        [orderId]
      );
    }
    if (status === "shipped") {
      await pg
        .raw(
          `update "fulfillment" f
              set shipped_at = coalesce(f.shipped_at, ?), updated_at = now()
            from "order_fulfillment" of
           where of.fulfillment_id = f.id and of.order_id = ?
             and (f.shipped_at is null)`,
          [eventAt, orderId]
        )
        .catch(() => undefined);
    }
    if (order.email) {
      emailSent = await sendShipmentUpdateEmail(container, {
        orderId,
        displayId: order.display_id,
        email: order.email,
        template: "order_shipped",
        courier,
        awb,
        trackingUrl: awb ? `https://shiprocket.co/tracking/${awb}` : null,
      }).catch(() => false);
    }
  } else if (status === "delivered") {
    if (isCod && ops) {
      await pg.raw(
        `update "order_operations" set cod_status = 'remittance_pending', updated_at = now() where order_id = ?`,
        [orderId]
      );
    }
    const fulfillmentRows = rowsOf<{ fulfillment_id: string }>(
      await pg.raw(
        `select of.fulfillment_id from "order_fulfillment" of
           join "fulfillment" f on f.id = of.fulfillment_id
          where of.order_id = ? and of.deleted_at is null
            and f.deleted_at is null and f.delivered_at is null
          order by f.created_at desc limit 1`,
        [orderId]
      )
    );
    const fulfillmentId = fulfillmentRows[0]?.fulfillment_id ?? null;
    if (fulfillmentId) {
      try {
        await markOrderFulfillmentAsDeliveredWorkflow(container).run({
          input: { orderId, fulfillmentId, no_notification: true },
        });
      } catch (error) {
        console.warn(`[shiprocket] mark delivered workflow failed order=${orderId}`, error);
        await pg
          .raw(
            `update "fulfillment" set delivered_at = coalesce(delivered_at, ?), updated_at = now() where id = ?`,
            [eventAt, fulfillmentId]
          )
          .catch(() => undefined);
      }
    }
    if (order.email) {
      emailSent = await sendShipmentUpdateEmail(container, {
        orderId,
        displayId: order.display_id,
        email: order.email,
        template: "order_delivered",
        courier,
        awb,
        trackingUrl: awb ? `https://shiprocket.co/tracking/${awb}` : null,
      }).catch(() => false);
    }
  } else if (status === "rto") {
    const reason = String(
      data.rto_reason ?? data.reason ?? data.current_status ?? payload.reason ?? "RTO"
    ).slice(0, 300);
    await pg.raw(
      `update "order_operations"
          set cod_status = case when payment_method = 'cod' and cod_status not in ('cancelled') then 'rto' else cod_status end,
              rto_reason = coalesce(rto_reason, ?),
              rto_initiated_at = coalesce(rto_initiated_at, ?),
              updated_at = now()
        where order_id = ?`,
      [reason, eventAt, orderId]
    );
  }

  return { processed: true, order_id: orderId, status, email_sent: emailSent };
}
