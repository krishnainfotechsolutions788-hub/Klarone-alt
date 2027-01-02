import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows";
import {
  ORDER_QUEUE_STATUSES,
  inrToPaise,
  type OrderQueueStatus,
} from "@klarone/shared";
import { CheckoutError } from "./api";
import { getPg, rowsOf } from "./pg";
import { retrieveOrderGraph } from "./cart";
import { confirmCodOrder, cancelInvoiceForOrder, findInvoiceRowByOrderId } from "./invoice";
import {
  sendOrderCancelledEmail,
  sendPostPurchaseDecisionEmail,
} from "./notifications";

export interface AdminOrderRow {
  id: string;
  display_id: number | null;
  email: string | null;
  status: string;
  canceled_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
  customer_id: string | null;
  currency_code: string;
}

export interface OrderOperationsRecord {
  order_id: string;
  payment_method: "prepaid" | "cod";
  cod_status: string;
  cod_fee_paise: number;
  cod_amount_due_paise: number;
  confirmation_due_at: string | Date | null;
  confirmed_by: string | null;
  confirmed_at: string | Date | null;
  rto_reason: string | null;
  rto_initiated_at: string | Date | null;
  notes: string | null;
  updated_at?: string | Date;
}

export const SHIPPED_SHIPMENT_STATUSES = ["shipped", "in_transit", "out_for_delivery", "delivered", "rto"];

export async function getAdminOrderRow(
  container: MedusaContainer,
  orderId: string
): Promise<AdminOrderRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<AdminOrderRow>(
    await pg.raw(
      `select id, display_id, email, status::text as status, canceled_at, created_at, updated_at,
              customer_id, currency_code
         from "order" where id = ? and deleted_at is null limit 1`,
      [orderId]
    )
  );
  return rows[0] ?? null;
}

export async function requireAdminOrder(
  container: MedusaContainer,
  orderId: string
): Promise<AdminOrderRow> {
  const row = await getAdminOrderRow(container, orderId);
  if (!row) throw new CheckoutError("NOT_FOUND", "Order not found.");
  return row;
}

export async function getOrderOpsRecord(
  container: MedusaContainer,
  orderId: string
): Promise<OrderOperationsRecord | null> {
  const pg = getPg(container);
  const rows = rowsOf<OrderOperationsRecord>(
    await pg.raw(`select * from "order_operations" where order_id = ? limit 1`, [orderId])
  );
  return rows[0] ?? null;
}

export function isOrderCanceled(order: { canceled_at?: unknown; status?: unknown }): boolean {
  return Boolean(order.canceled_at) || String(order.status ?? "") === "canceled";
}

async function orderHasShippedFulfillment(
  container: MedusaContainer,
  orderId: string
): Promise<boolean> {
  const pg = getPg(container);
  const rows = rowsOf<{ count: number }>(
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
  if (Number(rows[0]?.count ?? 0) > 0) return true;
  const events = rowsOf<{ count: number }>(
    await pg.raw(
      `select count(*)::int as count from "shipment_event"
        where order_id = ? and status in ('shipped','in_transit','out_for_delivery','delivered','rto')`,
      [orderId]
    )
  );
  return Number(events[0]?.count ?? 0) > 0;
}

export async function listOrderQueue(
  container: MedusaContainer,
  input: { status: string; limit?: number; offset?: number }
): Promise<{ status: OrderQueueStatus; queue: any[]; count: number }> {
  const status = String(input.status ?? "").trim() as OrderQueueStatus;
  if (!ORDER_QUEUE_STATUSES.includes(status)) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      `status must be one of: ${ORDER_QUEUE_STATUSES.join(", ")}`,
      { field: "status" }
    );
  }
  const pg = getPg(container);
  const limit = Math.min(100, Math.max(1, Math.floor(Number(input.limit) || 50)));
  const offset = Math.max(0, Math.floor(Number(input.offset) || 0));

  const baseFrom = `
    from "order" o
    left join "order_operations" oo on oo.order_id = o.id
    left join "checkout_session" cs on cs.order_id = o.id
   where o.deleted_at is null`;

  let condition = "";
  switch (status) {
    case "cod_pending_confirmation":
      condition = `and o.canceled_at is null and oo.payment_method = 'cod' and oo.cod_status = 'pending_confirmation'`;
      break;
    case "ready_to_ship":
      condition = `
        and o.canceled_at is null
        and o.status::text not in ('canceled','draft')
        and (
          (oo.payment_method = 'cod' and oo.cod_status = 'confirmed')
          or (coalesce(oo.payment_method, 'prepaid') = 'prepaid' and coalesce(cs.status, 'completed') = 'completed')
        )
        and not exists (
          select 1 from "shipment_event" se
           where se.order_id = o.id
             and se.status in ('shipped','in_transit','out_for_delivery','delivered','rto')
        )
        and not exists (
          select 1 from "order_fulfillment" of
          join "fulfillment" f on f.id = of.fulfillment_id
         where of.order_id = o.id and of.deleted_at is null and f.deleted_at is null
           and f.canceled_at is null and (f.shipped_at is not null or f.delivered_at is not null)
        )`;
      break;
    case "in_transit":
      condition = `
        and o.canceled_at is null
        and coalesce(oo.cod_status, '') not in ('rto','cancelled')
        and exists (
          select 1 from "shipment_event" se
           where se.order_id = o.id
             and se.status in ('shipped','in_transit','out_for_delivery')
        )
        and not exists (
          select 1 from "shipment_event" se2
           where se2.order_id = o.id and se2.status in ('delivered','rto')
        )`;
      break;
    case "delivered":
      condition = `
        and o.canceled_at is null
        and exists (
          select 1 from "shipment_event" se
           where se.order_id = o.id and se.status = 'delivered'
        )`;
      break;
    case "rto":
      condition = `
        and (
          coalesce(oo.cod_status, '') = 'rto'
          or exists (select 1 from "shipment_event" se where se.order_id = o.id and se.status = 'rto')
        )`;
      break;
    case "return_requested":
      condition = `
        and exists (
          select 1 from "return_request" rr
           where rr.order_id = o.id and rr.request_type = 'return' and rr.status = 'requested'
        )`;
      break;
    case "refund_requested":
      condition = `
        and exists (
          select 1 from "refund_detail" rd
           where rd.order_id = o.id and rd.status = 'requested'
        )`;
      break;
  }

  const selectSql = `
    select o.id, o.display_id, o.email, o.status::text as status, o.canceled_at,
           o.customer_id, o.created_at, o.updated_at,
           coalesce(oo.payment_method, 'prepaid') as payment_method,
           coalesce(oo.cod_status, 'not_applicable') as cod_status,
           coalesce(oo.cod_fee_paise, 0)::int as cod_fee_paise,
           coalesce(oo.cod_amount_due_paise, 0)::int as cod_amount_due_paise,
           oo.confirmation_due_at, oo.confirmed_at, oo.rto_reason, oo.rto_initiated_at,
           oo.notes,
           coalesce(cs.amount_paise, oo.cod_amount_due_paise, 0)::int as total_paise,
           (select rr.id from "return_request" rr
             where rr.order_id = o.id and rr.request_type = 'return' and rr.status = 'requested'
             order by rr.created_at desc limit 1) as open_return_request_id,
           (select rd.id from "refund_detail" rd
             where rd.order_id = o.id and rd.status = 'requested'
             order by rd.created_at desc limit 1) as open_refund_id
      ${baseFrom}
      ${condition}
     order by o.created_at desc
     limit ? offset ?`;

  const queue = rowsOf(await pg.raw(selectSql, [limit, offset]));
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count ${baseFrom} ${condition}`)
  );
  return { status, queue, count: Number(countRows[0]?.count ?? 0) };
}

export async function getOrderOperationsDetail(
  container: MedusaContainer,
  orderId: string
): Promise<Record<string, unknown>> {
  const pg = getPg(container);
  const order = await retrieveOrderGraph(container, orderId);
  const base = await getAdminOrderRow(container, orderId);
  if (!order || !base) throw new CheckoutError("NOT_FOUND", "Order not found.");

  const [ops, tax, requests, refunds, invoice, credits, events, session] = await Promise.all([
    getOrderOpsRecord(container, orderId),
    pg
      .raw(`select * from "order_tax_details" where order_id = ? limit 1`, [orderId])
      .then((r: unknown) => rowsOf(r)[0] ?? null),
    pg
      .raw(`select * from "return_request" where order_id = ? order by created_at desc`, [orderId])
      .then((r: unknown) => rowsOf(r)),
    pg
      .raw(`select * from "refund_detail" where order_id = ? order by created_at desc`, [orderId])
      .then((r: unknown) => rowsOf(r)),
    findInvoiceRowByOrderId(container, orderId),
    pg
      .raw(`select * from "credit_note" where order_id = ? order by issued_at desc`, [orderId])
      .then((r: unknown) => rowsOf(r)),
    pg
      .raw(`select * from "shipment_event" where order_id = ? order by event_at desc limit 100`, [
        orderId,
      ])
      .then((r: unknown) => rowsOf(r)),
    pg
      .raw(
        `select id, payment_method, status, amount_paise, razorpay_order_id, razorpay_payment_id,
                created_at, completed_at
           from "checkout_session" where order_id = ? order by created_at desc limit 1`,
        [orderId]
      )
      .then((r: unknown) => rowsOf(r)[0] ?? null),
  ]);

  return {
    order: {
      id: base.id,
      display_id: base.display_id,
      email: base.email,
      status: base.status,
      canceled_at: base.canceled_at,
      customer_id: base.customer_id,
      created_at: base.created_at,
      currency_code: base.currency_code,
      total_paise: inrToPaise(order.total),
      subtotal_paise: inrToPaise(order.subtotal),
      shipping_paise: inrToPaise(order.shipping_total),
      tax_paise: inrToPaise(order.tax_total),
      discount_paise: inrToPaise(order.discount_total),
      payment_status: order.payment_status,
      fulfillment_status: order.fulfillment_status ?? null,
      items: (order.items ?? []).map((item: any) => ({
        id: item.id,
        title: item.title,
        variant_id: item.variant_id ?? null,
        variant_title: item.variant_title ?? null,
        quantity: Number(item.quantity ?? 0),
        unit_price_paise: inrToPaise(item.unit_price),
        total_paise: inrToPaise(item.total),
        thumbnail: item.thumbnail ?? null,
      })),
      shipping_address: order.shipping_address ?? null,
      metadata: order.metadata ?? null,
    },
    operations: ops
      ? {
          ...ops,
          cod_fee_paise: Number(ops.cod_fee_paise),
          cod_amount_due_paise: Number(ops.cod_amount_due_paise),
        }
      : null,
    tax_details: tax,
    payment: session,
    return_requests: requests,
    refunds,
    invoice,
    credit_notes: credits,
    shipment_events: events,
  };
}

export async function confirmCodOrderAdmin(
  container: MedusaContainer,
  orderId: string,
  actorUserId: string | null
): Promise<{ status: string; invoice: unknown; order_id: string }> {
  await requireAdminOrder(container, orderId);
  try {
    const result = await confirmCodOrder(container, { orderId, confirmedBy: actorUserId });
    return { order_id: orderId, status: result.status, invoice: result.invoice };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === "ORDER_OPERATIONS_NOT_FOUND") {
      throw new CheckoutError("NOT_FOUND", "Order operations record not found.");
    }
    if (message === "NOT_A_COD_ORDER") {
      throw new CheckoutError("UNPROCESSABLE", "This is not a COD order.", {
        reason: "not_cod_order",
      });
    }
    if (message.startsWith("COD_NOT_CONFIRMABLE")) {
      throw new CheckoutError("CONFLICT", "This COD order cannot be confirmed in its current state.", {
        reason: "cod_not_confirmable",
        detail: message,
      });
    }
    if (message === "SELLER_CONFIG_MISSING" || message.startsWith("GST_MARGIN_SCHEME_NOT_CONFIGURED")) {
      throw new CheckoutError("UNPROCESSABLE", "Invoice configuration is incomplete.", {
        reason: message.split(":")[0],
      });
    }
    throw error;
  }
}

export async function cancelCodOrderAdmin(
  container: MedusaContainer,
  orderId: string,
  actorUserId: string | null,
  reason?: string | null
): Promise<{ order_id: string; cod_status: string; changed: boolean }> {
  const pg = getPg(container);
  const base = await requireAdminOrder(container, orderId);
  const ops = await getOrderOpsRecord(container, orderId);
  if (!ops || ops.payment_method !== "cod") {
    throw new CheckoutError("UNPROCESSABLE", "This is not a COD order.", {
      reason: "not_cod_order",
    });
  }
  if (ops.cod_status === "cancelled") {
    return { order_id: orderId, cod_status: "cancelled", changed: false };
  }
  if (!["pending_confirmation", "confirmed"].includes(ops.cod_status)) {
    throw new CheckoutError("CONFLICT", "This COD order has already shipped and cannot be cancelled.", {
      reason: "already_shipped",
      cod_status: ops.cod_status,
    });
  }
  if (await orderHasShippedFulfillment(container, orderId)) {
    throw new CheckoutError("CONFLICT", "This COD order has already been dispatched.", {
      reason: "already_shipped",
    });
  }
  if (!isOrderCanceled(base)) {
    await cancelOrderWorkflow(container).run({
      input: { order_id: orderId, no_notification: true, canceled_by: actorUserId ?? undefined },
    });
  }
  const note = `COD cancelled by admin${reason ? `: ${String(reason).slice(0, 300)}` : ""}.`;
  await pg.raw(
    `update "order_operations"
        set cod_status = 'cancelled',
            notes = coalesce(notes || E'\n', '') || ?,
            updated_at = now()
      where order_id = ?`,
    [note, orderId]
  );
  if (base.email) {
    await sendOrderCancelledEmail(container, {
      orderId,
      displayId: base.display_id,
      email: base.email,
      reason: reason ?? "Cancelled by our team",
      paymentMethod: "cod",
    }).catch(() => false);
  }
  return { order_id: orderId, cod_status: "cancelled", changed: true };
}

export async function cancelOrderAdmin(
  container: MedusaContainer,
  orderId: string,
  actorUserId: string | null,
  reason: string
): Promise<{ order_id: string; status: "cancelled"; refund_created: boolean; refund_id: string | null }> {
  const pg = getPg(container);
  const trimmedReason = String(reason ?? "").trim();
  if (!trimmedReason) {
    throw new CheckoutError("VALIDATION_ERROR", "reason is required.", { field: "reason" });
  }
  if (trimmedReason.length > 500) {
    throw new CheckoutError("VALIDATION_ERROR", "reason must be 500 characters or fewer.", {
      field: "reason",
    });
  }
  const base = await requireAdminOrder(container, orderId);
  if (isOrderCanceled(base)) {
    throw new CheckoutError("CONFLICT", "This order is already cancelled.", {
      reason: "already_cancelled",
    });
  }
  if (await orderHasShippedFulfillment(container, orderId)) {
    throw new CheckoutError("CONFLICT", "Dispatched orders cannot be cancelled. Use the return flow.", {
      reason: "already_shipped",
    });
  }
  const ops = await getOrderOpsRecord(container, orderId);
  const graph = await retrieveOrderGraph(container, orderId);
  await cancelOrderWorkflow(container).run({
    input: { order_id: orderId, no_notification: true, canceled_by: actorUserId ?? undefined },
  });

  let refundId: string | null = null;
  if (ops && ops.payment_method === "cod") {
    await pg.raw(
      `update "order_operations"
          set cod_status = 'cancelled',
              notes = coalesce(notes || E'\n', '') || ?,
              updated_at = now()
        where order_id = ?`,
      [`Order cancelled by admin: ${trimmedReason}`, orderId]
    );
  } else if (graph) {
    const paidPaise = inrToPaise(graph.total);
    if (paidPaise > 0) {
      const existing = rowsOf<{ id: string }>(
        await pg.raw(
          `select id from "refund_detail"
            where order_id = ? and status in ('requested','processing','processed')
            order by created_at desc limit 1`,
          [orderId]
        )
      );
      if (existing[0]) {
        refundId = existing[0].id;
      } else {
        refundId = `rfnd_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
        await pg.raw(
          `insert into "refund_detail"
             (id, order_id, amount_paise, method, status, reason, requested_by, created_at, updated_at)
           values (?, ?, ?, 'razorpay', 'requested', ?, ?, now(), now())`,
          [refundId, orderId, paidPaise, trimmedReason, actorUserId]
        );
      }
    }
  }
  await cancelInvoiceForOrder(container, orderId).catch(() => null);
  if (base.email) {
    await sendOrderCancelledEmail(container, {
      orderId,
      displayId: base.display_id,
      email: base.email,
      reason: trimmedReason,
      paymentMethod: ops?.payment_method ?? "prepaid",
      refundAmountPaise: ops?.payment_method === "cod" ? null : inrToPaise(graph?.total ?? 0),
    }).catch(() => false);
  }
  return { order_id: orderId, status: "cancelled", refund_created: Boolean(refundId), refund_id: refundId };
}

export async function addOrderNote(
  container: MedusaContainer,
  orderId: string,
  note: string,
  actorUserId: string | null
): Promise<{ order_id: string; notes: string; added: string }> {
  const trimmed = String(note ?? "").trim();
  if (!trimmed) {
    throw new CheckoutError("VALIDATION_ERROR", "note is required.", { field: "note" });
  }
  if (trimmed.length > 2000) {
    throw new CheckoutError("VALIDATION_ERROR", "note must be 2000 characters or fewer.", {
      field: "note",
    });
  }
  await requireAdminOrder(container, orderId);
  const pg = getPg(container);
  const added = `[${new Date().toISOString()}] ${actorUserId ?? "staff"}: ${trimmed}`;
  const rows = rowsOf<{ notes: string | null }>(
    await pg.raw(
      `insert into "order_operations"
         (order_id, payment_method, cod_status, notes, updated_at)
       values (?, 'prepaid', 'not_applicable', ?, now())
       on conflict (order_id) do update
         set notes = coalesce("order_operations".notes || E'\n', '') || excluded.notes,
             updated_at = now()
       returning notes`,
      [orderId, added]
    )
  );
  return { order_id: orderId, notes: rows[0]?.notes ?? added, added };
}

export interface ReturnRequestRow {
  id: string;
  order_id: string;
  customer_id: string | null;
  request_type: "cancel" | "return";
  reason_code: string;
  notes: string | null;
  photo_object_keys: string[] | string;
  status: string;
  decided_by: string | null;
  decided_at: string | Date | null;
  medusa_return_id: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

function serializeReturnRequest(row: ReturnRequestRow) {
  let photos: string[] = [];
  if (Array.isArray(row.photo_object_keys)) photos = row.photo_object_keys;
  else if (typeof row.photo_object_keys === "string") {
    try {
      const parsed = JSON.parse(row.photo_object_keys);
      if (Array.isArray(parsed)) photos = parsed.map(String);
    } catch {
      photos = [];
    }
  }
  return {
    id: row.id,
    order_id: row.order_id,
    customer_id: row.customer_id ?? null,
    request_type: row.request_type,
    reason_code: row.reason_code,
    notes: row.notes ?? null,
    photo_object_keys: photos,
    status: row.status,
    decided_by: row.decided_by ?? null,
    decided_at: row.decided_at ? new Date(row.decided_at).toISOString() : null,
    medusa_return_id: row.medusa_return_id ?? null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export async function decideReturnRequest(
  container: MedusaContainer,
  input: {
    orderId: string;
    requestId: string;
    decision: string;
    note?: string | null;
    actorUserId: string | null;
  }
) {
  const pg = getPg(container);
  const orderId = String(input.orderId ?? "").trim();
  const requestId = String(input.requestId ?? "").trim();
  const decision = String(input.decision ?? "").trim().toLowerCase();
  if (decision !== "approved" && decision !== "rejected") {
    throw new CheckoutError("VALIDATION_ERROR", 'decision must be "approved" or "rejected".', {
      field: "decision",
    });
  }
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 1000) : "";
  await requireAdminOrder(container, orderId);

  const rows = rowsOf<ReturnRequestRow>(
    await pg.raw(
      `select * from "return_request" where id = ? and order_id = ? limit 1`,
      [requestId, orderId]
    )
  );
  const request = rows[0];
  if (!request) {
    throw new CheckoutError("NOT_FOUND", "Return request not found.");
  }
  if (request.status !== "requested") {
    throw new CheckoutError("CONFLICT", "This request has already been decided.", {
      reason: "request_already_decided",
      status: request.status,
    });
  }
  const updated = rowsOf<ReturnRequestRow>(
    await pg.raw(
      `update "return_request"
          set status = ?, decided_by = ?, decided_at = now(), updated_at = now()
        where id = ? and order_id = ? and status = 'requested'
        returning *`,
      [decision, input.actorUserId, requestId, orderId]
    )
  );
  const row = updated[0];
  if (!row) {
    throw new CheckoutError("CONFLICT", "This request has already been decided.", {
      reason: "request_already_decided",
    });
  }
  await addOrderNote(
    container,
    orderId,
    `${request.request_type === "cancel" ? "Cancellation" : "Return"} request ${requestId} ${decision}${
      note ? `: ${note}` : ""
    }`,
    input.actorUserId
  ).catch(() => undefined);

  const base = await requireAdminOrder(container, orderId);
  if (base.email) {
    await sendPostPurchaseDecisionEmail(container, {
      orderId,
      displayId: base.display_id,
      email: base.email,
      requestId,
      requestType: request.request_type,
      status: decision,
      note: note || null,
    }).catch(() => false);
  }
  return serializeReturnRequest(row);
}

export async function addCustomerNote(
  container: MedusaContainer,
  customerId: string,
  note: string,
  actorUserId: string | null
): Promise<{ customer_id: string; notes: Array<Record<string, unknown>> }> {
  const trimmed = String(note ?? "").trim();
  if (!trimmed) {
    throw new CheckoutError("VALIDATION_ERROR", "note is required.", { field: "note" });
  }
  if (trimmed.length > 2000) {
    throw new CheckoutError("VALIDATION_ERROR", "note must be 2000 characters or fewer.", {
      field: "note",
    });
  }
  const pg = getPg(container);
  const customerRows = rowsOf<{ id: string; metadata: any }>(
    await pg.raw(`select id, metadata from "customer" where id = ? and deleted_at is null limit 1`, [
      customerId,
    ])
  );
  const customer = customerRows[0];
  if (!customer) throw new CheckoutError("NOT_FOUND", "Customer not found.");
  const metadata =
    customer.metadata && typeof customer.metadata === "object" && !Array.isArray(customer.metadata)
      ? customer.metadata
      : {};
  const existing = Array.isArray(metadata.internal_notes) ? metadata.internal_notes : [];
  const entry = { at: new Date().toISOString(), by: actorUserId ?? "staff", note: trimmed };
  const notes = [...existing, entry].slice(-100);
  await pg.raw(`update "customer" set metadata = ?::jsonb, updated_at = now() where id = ?`, [
    JSON.stringify({ ...metadata, internal_notes: notes }),
    customerId,
  ]);
  return { customer_id: customerId, notes };
}
