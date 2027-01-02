import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  REFUND_METHODS,
  inrToPaise,
  type RefundMethod,
} from "@klarone/shared";
import { CheckoutError } from "./api";
import { getPg, rowsOf } from "./pg";
import { retrieveOrderGraph } from "./cart";
import { getCheckoutConfig } from "./checkout-config";
import { refundRazorpayPayment } from "./razorpay";
import { requireAdminOrder, getOrderOpsRecord } from "./ops";
import {
  sendPostPurchaseDecisionEmail,
  sendRefundProcessedEmail,
} from "./notifications";

export interface RefundDetailRow {
  id: string;
  order_id: string;
  medusa_refund_id: string | null;
  amount_paise: number;
  method: RefundMethod;
  razorpay_refund_id: string | null;
  payout_reference: string | null;
  status: string;
  reason: string;
  requested_by: string | null;
  processed_by: string | null;
  processed_at: string | Date | null;
  failure_reason: string | null;
  idempotency_key: string | null;
  created_at: string | Date;
  updated_at: string | Date;
  order_display_id?: number | null;
  order_email?: string | null;
}

export function serializeRefund(row: RefundDetailRow) {
  return {
    id: row.id,
    order_id: row.order_id,
    order_display_id: row.order_display_id ?? null,
    medusa_refund_id: row.medusa_refund_id ?? null,
    amount_paise: Number(row.amount_paise),
    method: row.method,
    razorpay_refund_id: row.razorpay_refund_id ?? null,
    payout_reference: row.payout_reference ?? null,
    status: row.status,
    reason: row.reason,
    requested_by: row.requested_by ?? null,
    processed_by: row.processed_by ?? null,
    processed_at: row.processed_at ? new Date(row.processed_at).toISOString() : null,
    failure_reason: row.failure_reason ?? null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export async function listRefundDetails(
  container: MedusaContainer,
  filters: { status?: string; orderId?: string; limit?: number; offset?: number } = {}
): Promise<{ refunds: ReturnType<typeof serializeRefund>[]; count: number }> {
  const pg = getPg(container);
  const clauses: string[] = [];
  const bindings: unknown[] = [];
  if (filters.status) {
    clauses.push(`rd.status = ?`);
    bindings.push(filters.status);
  }
  if (filters.orderId) {
    clauses.push(`rd.order_id = ?`);
    bindings.push(filters.orderId);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 100)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  const rows = rowsOf<RefundDetailRow>(
    await pg.raw(
      `select rd.*, o.display_id as order_display_id, o.email as order_email
         from "refund_detail" rd
         left join "order" o on o.id = rd.order_id
         ${where}
        order by rd.created_at desc
        limit ? offset ?`,
      [...bindings, limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "refund_detail" rd ${where}`, bindings)
  );
  return {
    refunds: rows.map((row) => ({ ...serializeRefund(row), order_email: row.order_email ?? null })),
    count: Number(countRows[0]?.count ?? 0),
  };
}

export async function getRefundDetailById(
  container: MedusaContainer,
  refundId: string
): Promise<RefundDetailRow | null> {
  const pg = getPg(container);
  const rows = rowsOf<RefundDetailRow>(
    await pg.raw(
      `select rd.*, o.display_id as order_display_id, o.email as order_email
         from "refund_detail" rd
         left join "order" o on o.id = rd.order_id
        where rd.id = ? limit 1`,
      [refundId]
    )
  );
  return rows[0] ?? null;
}

async function resolvePaidCap(
  container: MedusaContainer,
  orderId: string,
  paymentMethod: "prepaid" | "cod"
): Promise<number> {
  const graph = await retrieveOrderGraph(container, orderId);
  const orderTotal = graph ? inrToPaise(graph.total) : 0;
  if (paymentMethod === "cod") {
    const ops = await getOrderOpsRecord(container, orderId);
    return Math.max(Number(ops?.cod_amount_due_paise ?? 0), orderTotal);
  }
  return orderTotal;
}

async function resolvePaymentId(
  container: MedusaContainer,
  orderId: string
): Promise<string | null> {
  const pg = getPg(container);
  const sessionRows = rowsOf<{ razorpay_payment_id: string | null }>(
    await pg.raw(
      `select razorpay_payment_id from "checkout_session"
        where order_id = ? and razorpay_payment_id is not null
        order by created_at desc limit 1`,
      [orderId]
    )
  );
  if (sessionRows[0]?.razorpay_payment_id) return sessionRows[0].razorpay_payment_id;
  const orderRows = rowsOf<{ payment_id: string | null }>(
    await pg.raw(
      `select metadata->>'razorpay_payment_id' as payment_id from "order" where id = ? limit 1`,
      [orderId]
    )
  );
  return orderRows[0]?.payment_id ?? null;
}

export interface CreateRefundInput {
  orderId: string;
  amountPaise: number;
  method: RefundMethod;
  reason: string;
  payoutReference?: string | null;
  actorUserId: string | null;
  canProcess: boolean;
  idempotencyKey?: string | null;
}

export async function createOrderRefund(
  container: MedusaContainer,
  input: CreateRefundInput
): Promise<{ refund: ReturnType<typeof serializeRefund>; executed: boolean; statusCode: number }> {
  const pg = getPg(container);
  const orderId = String(input.orderId ?? "").trim();
  const base = await requireAdminOrder(container, orderId);
  if (base.canceled_at && input.method === "razorpay") {
    // Refunds on cancelled orders are allowed (that is how cancellation refunds are paid).
  }
  if (!REFUND_METHODS.includes(input.method)) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      `method must be one of: ${REFUND_METHODS.join(", ")}`,
      { field: "method" }
    );
  }
  const amountPaise = Math.round(Number(input.amountPaise));
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    throw new CheckoutError("VALIDATION_ERROR", "amount_paise must be a positive integer.", {
      field: "amount_paise",
    });
  }
  const reason = String(input.reason ?? "").trim();
  if (!reason) {
    throw new CheckoutError("VALIDATION_ERROR", "reason is required.", { field: "reason" });
  }
  if (reason.length > 500) {
    throw new CheckoutError("VALIDATION_ERROR", "reason must be 500 characters or fewer.", {
      field: "reason",
    });
  }
  const payoutReference =
    typeof input.payoutReference === "string" && input.payoutReference.trim()
      ? input.payoutReference.trim().slice(0, 200)
      : null;

  const ops = await getOrderOpsRecord(container, orderId);
  const paymentMethod = ops?.payment_method ?? "prepaid";
  if (paymentMethod === "cod" && input.method !== "cod_bank_transfer") {
    throw new CheckoutError(
      "UNPROCESSABLE",
      "COD refunds must be paid via bank/UPI transfer (cod_bank_transfer), never cash.",
      { reason: "cod_refund_method_invalid" }
    );
  }
  if (paymentMethod !== "cod" && input.method !== "razorpay") {
    throw new CheckoutError(
      "UNPROCESSABLE",
      "Prepaid refunds are returned to the original payment method via Razorpay.",
      { reason: "prepaid_refund_method_invalid" }
    );
  }

  if (input.idempotencyKey) {
    const existing = rowsOf<RefundDetailRow>(
      await pg.raw(
        `select rd.*, o.display_id as order_display_id, o.email as order_email
           from "refund_detail" rd
           left join "order" o on o.id = rd.order_id
          where rd.idempotency_key = ? limit 1`,
        [input.idempotencyKey]
      )
    );
    const row = existing[0];
    if (row) {
      if (row.order_id !== orderId || Number(row.amount_paise) !== amountPaise) {
        throw new CheckoutError(
          "CONFLICT",
          "This Idempotency-Key was already used for a different refund.",
          { reason: "idempotency_key_reused" }
        );
      }
      if (row.status === "failed" && input.canProcess) {
        const retried = await processRefundRow(container, row, {
          actorUserId: input.actorUserId,
          payoutReference: payoutReference ?? row.payout_reference,
        });
        return { refund: serializeRefund(retried), executed: true, statusCode: 200 };
      }
      return { refund: serializeRefund(row), executed: row.status === "processed", statusCode: 200 };
    }
  }

  const cap = await resolvePaidCap(container, orderId, paymentMethod);
  const existingSum = rowsOf<{ total: string | number }>(
    await pg.raw(
      `select coalesce(sum(amount_paise), 0) as total from "refund_detail"
        where order_id = ? and status in ('requested','processing','processed')`,
      [orderId]
    )
  );
  const committed = Number(existingSum[0]?.total ?? 0);
  if (cap > 0 && committed + amountPaise > cap) {
    throw new CheckoutError("UNPROCESSABLE", "Refund amount exceeds the paid amount.", {
      reason: "refund_exceeds_paid",
      paid_paise: cap,
      already_refunded_paise: committed,
      remaining_paise: Math.max(0, cap - committed),
    });
  }
  if (input.canProcess && input.method === "cod_bank_transfer" && !payoutReference) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "payout_reference is required to process a COD bank/UPI refund.",
      { field: "payout_reference" }
    );
  }

  const id = `rfnd_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  const inserted = rowsOf<RefundDetailRow>(
    await pg.raw(
      `insert into "refund_detail"
         (id, order_id, amount_paise, method, payout_reference, status, reason,
          requested_by, idempotency_key, created_at, updated_at)
       values (?, ?, ?, ?, ?, 'requested', ?, ?, ?, now(), now())
       on conflict (idempotency_key) where idempotency_key is not null do nothing
       returning *`,
      [
        id,
        orderId,
        amountPaise,
        input.method,
        payoutReference,
        reason,
        input.actorUserId,
        input.idempotencyKey ?? null,
      ]
    )
  );
  if (inserted.length === 0) {
    // Race on the partial unique index for idempotency_key.
    const existing = rowsOf<RefundDetailRow>(
      await pg.raw(
        `select rd.*, o.display_id as order_display_id, o.email as order_email
           from "refund_detail" rd
           left join "order" o on o.id = rd.order_id
          where rd.idempotency_key = ? limit 1`,
        [input.idempotencyKey]
      )
    );
    const row = existing[0];
    if (!row) throw new CheckoutError("CONFLICT", "Refund could not be created.");
    return { refund: serializeRefund(row), executed: row.status === "processed", statusCode: 200 };
  }
  let row = inserted[0];
  if (input.canProcess) {
    row = await processRefundRow(container, row, {
      actorUserId: input.actorUserId,
      payoutReference,
    });
    return { refund: serializeRefund(row), executed: true, statusCode: 201 };
  }
  const filled = (await getRefundDetailById(container, row.id)) ?? row;
  return { refund: serializeRefund(filled), executed: false, statusCode: 201 };
}

export async function processRefundById(
  container: MedusaContainer,
  refundId: string,
  opts: { actorUserId: string | null; payoutReference?: string | null }
): Promise<{ refund: ReturnType<typeof serializeRefund>; changed: boolean }> {
  const row = await getRefundDetailById(container, refundId);
  if (!row) throw new CheckoutError("NOT_FOUND", "Refund not found.");
  if (row.status === "processed") {
    return { refund: serializeRefund(row), changed: false };
  }
  if (row.status === "processing") {
    throw new CheckoutError("CONFLICT", "This refund is already being processed.", {
      reason: "refund_in_progress",
    });
  }
  const updated = await processRefundRow(container, row, opts);
  return { refund: serializeRefund(updated), changed: true };
}

async function processRefundRow(
  container: MedusaContainer,
  row: RefundDetailRow,
  opts: { actorUserId: string | null; payoutReference?: string | null }
): Promise<RefundDetailRow> {
  const pg = getPg(container);
  const payoutReference =
    (opts.payoutReference && opts.payoutReference.trim()) || row.payout_reference || null;

  if (row.method === "cod_bank_transfer" && !payoutReference) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "payout_reference is required to process a COD bank/UPI refund.",
      { field: "payout_reference" }
    );
  }

  const claimed = rowsOf<RefundDetailRow>(
    await pg.raw(
      `update "refund_detail"
          set status = 'processing', processed_by = ?, payout_reference = ?,
              failure_reason = null, updated_at = now()
        where id = ? and status in ('requested','failed')
        returning *`,
      [opts.actorUserId, payoutReference, row.id]
    )
  );
  const claimedRow = claimed[0];
  if (!claimedRow) {
    const latest = await getRefundDetailById(container, row.id);
    if (latest?.status === "processed") return latest;
    throw new CheckoutError("CONFLICT", "This refund is already being processed.", {
      reason: "refund_in_progress",
    });
  }

  let razorpayRefundId: string | null = null;
  try {
    if (claimedRow.method === "razorpay") {
      let paymentId = await resolvePaymentId(container, claimedRow.order_id);
      const config = getCheckoutConfig();
      if (!paymentId) {
        if (config.razorpayMock) {
          paymentId = `pay_mock_${claimedRow.order_id}`;
        } else {
          throw new CheckoutError(
            "UNPROCESSABLE",
            "The original payment reference was not found for this order.",
            { reason: "payment_id_missing" }
          );
        }
      }
      const result = await refundRazorpayPayment({
        paymentId,
        amountPaise: Number(claimedRow.amount_paise),
        reason: claimedRow.reason,
        notes: { order_id: claimedRow.order_id, refund_id: claimedRow.id },
      });
      if (String(result.status).toLowerCase() === "failed") {
        throw new CheckoutError("SERVICE_UNAVAILABLE", "The payment provider rejected the refund.", {
          reason: "razorpay_refund_failed",
        });
      }
      razorpayRefundId = result.id;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await pg.raw(
      `update "refund_detail"
          set status = 'failed', failure_reason = ?, processed_by = ?, updated_at = now()
        where id = ?`,
      [message.slice(0, 500), opts.actorUserId, row.id]
    );
    if (error instanceof CheckoutError) throw error;
    throw new CheckoutError("SERVICE_UNAVAILABLE", "The refund could not be processed.", {
      reason: "refund_provider_error",
    });
  }

  const processed = rowsOf<RefundDetailRow>(
    await pg.raw(
      `update "refund_detail"
          set status = 'processed', razorpay_refund_id = coalesce(?, razorpay_refund_id),
              payout_reference = coalesce(?, payout_reference),
              processed_by = ?, processed_at = now(), failure_reason = null, updated_at = now()
        where id = ?
        returning *`,
      [razorpayRefundId, payoutReference, opts.actorUserId, row.id]
    )
  );
  const finalRow = processed[0] ?? claimedRow;

  const base = await requireAdminOrder(container, finalRow.order_id).catch(() => null);

  // Advance a linked approved/received return request to refunded.
  let linkedRequest: { id: string; request_type: string; status: string } | null = null;
  const requestRows = rowsOf<{ id: string; request_type: string; status: string }>(
    await pg.raw(
      `update "return_request"
          set status = 'refunded', updated_at = now()
        where id = (
          select id from "return_request"
           where order_id = ? and request_type = 'return' and status in ('approved','received')
           order by created_at desc limit 1
        )
        returning id, request_type, status`,
      [finalRow.order_id]
    )
  );
  linkedRequest = requestRows[0] ?? null;

  if (base?.email) {
    await sendRefundProcessedEmail(container, {
      orderId: finalRow.order_id,
      displayId: base.display_id,
      email: base.email,
      refundId: Number(finalRow.amount_paise) > 0 ? finalRow.id : finalRow.id,
      amountPaise: Number(finalRow.amount_paise),
      method: finalRow.method,
      payoutReference: finalRow.payout_reference,
      reason: finalRow.reason,
    }).catch(() => false);
    if (linkedRequest) {
      await sendPostPurchaseDecisionEmail(container, {
        orderId: finalRow.order_id,
        displayId: base.display_id,
        email: base.email,
        requestId: linkedRequest.id,
        requestType: "return",
        status: "refunded",
        refundAmountPaise: Number(finalRow.amount_paise),
      }).catch(() => false);
    }
  }

  return finalRow;
}
