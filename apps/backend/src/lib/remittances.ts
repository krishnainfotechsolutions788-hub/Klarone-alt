import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { CheckoutError } from "./api";
import { getCheckoutConfig } from "./checkout-config";
import { getPg, rowsOf } from "./pg";

export interface CodRemittanceRow {
  id: string;
  shiprocket_remittance_id: string;
  amount_paise: number;
  remitted_at: string | Date;
  reference: string;
  status: string;
  reconciled_by: string | null;
  reconciled_at: string | Date | null;
  created_at?: string | Date;
}

function serializeRemittance(
  row: CodRemittanceRow,
  orders: Array<{ order_id: string; amount_paise: number }> = []
) {
  const matched = orders.reduce((sum, entry) => sum + Number(entry.amount_paise ?? 0), 0);
  return {
    id: row.id,
    shiprocket_remittance_id: row.shiprocket_remittance_id,
    amount_paise: Number(row.amount_paise),
    remitted_at: new Date(row.remitted_at).toISOString(),
    reference: row.reference,
    status: row.status,
    reconciled_by: row.reconciled_by ?? null,
    reconciled_at: row.reconciled_at ? new Date(row.reconciled_at).toISOString() : null,
    matched_paise: matched,
    unmatched_paise: Number(row.amount_paise) - matched,
    orders,
    created_at: row.created_at ? new Date(row.created_at).toISOString() : undefined,
  };
}

async function loadRemittanceOrders(
  pg: any,
  remittanceId: string
): Promise<Array<{ order_id: string; amount_paise: number }>> {
  const rows = rowsOf<{ order_id: string; amount_paise: number }>(
    await pg.raw(
      `select order_id, amount_paise from "cod_remittance_order" where remittance_id = ? order by order_id`,
      [remittanceId]
    )
  );
  return rows.map((row) => ({ order_id: row.order_id, amount_paise: Number(row.amount_paise) }));
}

export async function listCodRemittances(
  container: MedusaContainer,
  filters: { status?: string; limit?: number; offset?: number } = {}
) {
  const pg = getPg(container);
  const clauses: string[] = [];
  const bindings: unknown[] = [];
  if (filters.status) {
    clauses.push(`status = ?`);
    bindings.push(filters.status);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 100)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  const rows = rowsOf<CodRemittanceRow>(
    await pg.raw(
      `select * from "cod_remittance" ${where} order by remitted_at desc, created_at desc limit ? offset ?`,
      [...bindings, limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "cod_remittance" ${where}`, bindings)
  );
  const remittances: Array<ReturnType<typeof serializeRemittance>> = [];
  for (const row of rows) {
    const orders = await loadRemittanceOrders(pg, row.id);
    remittances.push(serializeRemittance(row, orders));
  }
  return { remittances, count: Number(countRows[0]?.count ?? 0) };
}

export async function getCodRemittanceById(
  container: MedusaContainer,
  remittanceId: string
) {
  const pg = getPg(container);
  const rows = rowsOf<CodRemittanceRow>(
    await pg.raw(`select * from "cod_remittance" where id = ? limit 1`, [remittanceId])
  );
  const row = rows[0];
  if (!row) return null;
  const orders = await loadRemittanceOrders(pg, row.id);
  return serializeRemittance(row, orders);
}

export async function recordCodRemittance(
  container: MedusaContainer,
  input: {
    shiprocketRemittanceId: string;
    amountPaise: number;
    remittedAt?: string | Date | null;
    reference?: string | null;
  }
): Promise<{ remittance: CodRemittanceRow; created: boolean }> {
  const pg = getPg(container);
  const remittanceId = String(input.shiprocketRemittanceId ?? "").trim();
  if (!remittanceId) {
    throw new CheckoutError("VALIDATION_ERROR", "shiprocket_remittance_id is required.", {
      field: "shiprocket_remittance_id",
    });
  }
  if (remittanceId.length > 120) {
    throw new CheckoutError("VALIDATION_ERROR", "shiprocket_remittance_id is too long.", {
      field: "shiprocket_remittance_id",
    });
  }
  const amountPaise = Math.round(Number(input.amountPaise));
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    throw new CheckoutError("VALIDATION_ERROR", "amount_paise must be a positive integer.", {
      field: "amount_paise",
    });
  }
  let remittedAt = input.remittedAt ? new Date(input.remittedAt) : new Date();
  if (Number.isNaN(remittedAt.getTime())) {
    throw new CheckoutError("VALIDATION_ERROR", "remitted_at must be a valid date.", {
      field: "remitted_at",
    });
  }
  const reference = String(input.reference ?? "").trim().slice(0, 200) || "Shiprocket COD remittance";
  const id = `rem_${randomUUID().replace(/-/g, "").slice(0, 24)}`;

  const inserted = rowsOf<CodRemittanceRow>(
    await pg.raw(
      `insert into "cod_remittance"
         (id, shiprocket_remittance_id, amount_paise, remitted_at, reference, status, created_at)
       values (?, ?, ?, ?, ?, 'received', now())
       on conflict (shiprocket_remittance_id) do update
         set amount_paise = excluded.amount_paise,
             remitted_at = excluded.remitted_at,
             reference = excluded.reference
       returning *`,
      [id, remittanceId, amountPaise, remittedAt, reference]
    )
  );
  const remittance = inserted[0];
  if (!remittance) throw new CheckoutError("INTERNAL_ERROR", "Remittance could not be recorded.");
  const existingLinks = await loadRemittanceOrders(pg, remittance.id);
  return {
    remittance: {
      ...remittance,
      orders: existingLinks as any,
    } as CodRemittanceRow,
    created: remittance.id === id,
  };
}

export async function syncCodRemittances(
  container: MedusaContainer,
  input: {
    batches?: Array<{
      shiprocket_remittance_id?: string;
      remittance_id?: string;
      amount_paise?: number;
      remitted_at?: string;
      reference?: string;
    }>;
  } = {}
): Promise<{
  synced: number;
  created: number;
  updated: number;
  mode: "mock" | "live";
  remittances: ReturnType<typeof serializeRemittance>[];
  unmatched_orders: number;
}> {
  const pg = getPg(container);
  const created: CodRemittanceRow[] = [];
  let createdCount = 0;
  let updatedCount = 0;

  const batches = Array.isArray(input.batches) ? input.batches : [];
  if (batches.length > 0) {
    for (const batch of batches.slice(0, 100)) {
      const recorded = await recordCodRemittance(container, {
        shiprocketRemittanceId: String(batch.shiprocket_remittance_id ?? batch.remittance_id ?? ""),
        amountPaise: Number(batch.amount_paise ?? 0),
        remittedAt: batch.remitted_at ?? null,
        reference: batch.reference ?? null,
      });
      created.push(recorded.remittance);
      if (recorded.created) createdCount += 1;
      else updatedCount += 1;
    }
  } else {
    const config = getCheckoutConfig();
    if (config.shiprocketMock) {
      // Deterministic mock sync: bundle delivered COD orders not yet in a
      // remittance batch into one batch per IST delivery day.
      const pending = rowsOf<{
        order_id: string;
        amount_paise: number;
        day: string;
      }>(
        await pg.raw(
          `select oo.order_id,
                  greatest(oo.cod_amount_due_paise, 0)::int as amount_paise,
                  to_char(coalesce(max(se.event_at), now()) at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day
             from "order_operations" oo
             left join "shipment_event" se
               on se.order_id = oo.order_id and se.status = 'delivered'
            where oo.payment_method = 'cod'
              and oo.cod_status in ('delivered', 'remittance_pending')
              and not exists (
                select 1 from "cod_remittance_order" cro where cro.order_id = oo.order_id
              )
            group by oo.order_id, oo.cod_amount_due_paise
            order by day asc`
        )
      );
      if (pending.length > 0) {
        const groups = new Map<
          string,
          { total: number; orders: Array<{ order_id: string; amount_paise: number }> }
        >();
        for (const row of pending) {
          const key = String(row.day);
          const group = groups.get(key) ?? { total: 0, orders: [] };
          const amount = Number(row.amount_paise ?? 0);
          group.total += amount;
          group.orders.push({ order_id: row.order_id, amount_paise: amount });
          groups.set(key, group);
        }
        for (const [day, group] of groups) {
          if (group.total <= 0) continue;
          const baseRemittanceId = `MOCK-REM-${day.replace(/-/g, "")}`;
          // Never append new orders to an already reconciled batch; open a new
          // suffix batch for the same IST day instead.
          let remittanceId = baseRemittanceId;
          for (let seq = 1; seq < 1000; seq++) {
            const candidate = seq === 1 ? baseRemittanceId : `${baseRemittanceId}-${seq}`;
            const existing = rowsOf<{ id: string; status: string }>(
              await pg.raw(
                `select id, status from "cod_remittance" where shiprocket_remittance_id = ? limit 1`,
                [candidate]
              )
            );
            if (!existing[0] || existing[0].status !== "reconciled") {
              remittanceId = candidate;
              break;
            }
          }
          const reference =
            remittanceId === baseRemittanceId
              ? `Mock Shiprocket remittance ${day}`
              : `Mock Shiprocket remittance ${day} (${remittanceId.slice(baseRemittanceId.length + 1)})`;
          const recorded = await recordCodRemittance(container, {
            shiprocketRemittanceId: remittanceId,
            amountPaise: group.total,
            remittedAt: new Date(),
            reference,
          });
          // Link the delivered orders in this batch so reconciliation can match them.
          for (const entry of group.orders) {
            if (entry.amount_paise <= 0) continue;
            await pg.raw(
              `insert into "cod_remittance_order" (remittance_id, order_id, amount_paise)
               values (?, ?, ?)
               on conflict (remittance_id, order_id) do nothing`,
              [recorded.remittance.id, entry.order_id, entry.amount_paise]
            );
          }
          // Recompute batch amount from linked orders (handles repeated syncs on the same IST day).
          const totals = rowsOf<{ total: number }>(
            await pg.raw(
              `select coalesce(sum(amount_paise), 0)::int as total
                 from "cod_remittance_order" where remittance_id = ?`,
              [recorded.remittance.id]
            )
          );
          const linkedTotal = Number(totals[0]?.total ?? 0);
          if (linkedTotal > 0 && linkedTotal !== Number(recorded.remittance.amount_paise)) {
            await pg.raw(
              `update "cod_remittance" set amount_paise = ? where id = ?`,
              [linkedTotal, recorded.remittance.id]
            );
          }
          created.push(recorded.remittance);
          if (recorded.created) createdCount += 1;
          else updatedCount += 1;
        }
      }
    }
  }

  const unmatchedRows = rowsOf<{ count: number }>(
    await pg.raw(
      `select count(*)::int as count
         from "order_operations" oo
        where oo.payment_method = 'cod'
          and oo.cod_status in ('delivered', 'remittance_pending')
          and not exists (select 1 from "cod_remittance_order" cro where cro.order_id = oo.order_id)`
    )
  );

  const remittancePayload: Array<ReturnType<typeof serializeRemittance>> = [];
  for (const row of created) {
    const fresh = await getCodRemittanceById(container, row.id);
    if (fresh) remittancePayload.push(fresh);
  }
  const unique = new Map(remittancePayload.map((item) => [item.id, item]));
  return {
    synced: created.length,
    created: createdCount,
    updated: updatedCount,
    mode: getCheckoutConfig().shiprocketMock ? "mock" : "live",
    remittances: Array.from(unique.values()),
    unmatched_orders: Number(unmatchedRows[0]?.count ?? 0),
  };
}

export async function reconcileCodRemittance(
  container: MedusaContainer,
  input: {
    remittanceId: string;
    orderIds: string[];
    amounts?: Record<string, number>;
    actorUserId: string | null;
  }
) {
  const pg = getPg(container);
  const remittanceId = String(input.remittanceId ?? "").trim();
  const orderIds = Array.from(
    new Set(
      (Array.isArray(input.orderIds) ? input.orderIds : [])
        .map((id) => String(id ?? "").trim())
        .filter(Boolean)
    )
  );
  if (orderIds.length === 0) {
    throw new CheckoutError("VALIDATION_ERROR", "order_ids must contain at least one order id.", {
      field: "order_ids",
    });
  }
  if (orderIds.length > 200) {
    throw new CheckoutError("VALIDATION_ERROR", "order_ids cannot exceed 200 entries.", {
      field: "order_ids",
    });
  }

  // Preload order refs for validation & default amounts.
  const orderRows = rowsOf<{
    order_id: string;
    payment_method: string;
    cod_status: string;
    cod_amount_due_paise: number;
  }>(
    await pg.raw(
      `select oo.order_id, oo.payment_method, oo.cod_status, oo.cod_amount_due_paise
         from "order_operations" oo
        where oo.order_id = any(?::text[])`,
      [orderIds]
    )
  );
  const byOrder = new Map(orderRows.map((row) => [row.order_id, row]));
  const amounts: Record<string, number> = {};
  for (const orderId of orderIds) {
    const row = byOrder.get(orderId);
    if (!row) {
      throw new CheckoutError("NOT_FOUND", `Order ${orderId} was not found.`, {
        reason: "order_not_found",
        order_id: orderId,
      });
    }
    if (row.payment_method !== "cod") {
      throw new CheckoutError("UNPROCESSABLE", `Order ${orderId} is not a COD order.`, {
        reason: "not_cod_order",
        order_id: orderId,
      });
    }
    if (!["delivered", "remittance_pending", "settled"].includes(row.cod_status)) {
      throw new CheckoutError(
        "UNPROCESSABLE",
        `Order ${orderId} is not delivered or awaiting remittance.`,
        { reason: "cod_not_delivered", order_id: orderId, cod_status: row.cod_status }
      );
    }
    const rawAmount = input.amounts ? input.amounts[orderId] : undefined;
    const amount =
      rawAmount === undefined
        ? Math.round(Number(row.cod_amount_due_paise ?? 0))
        : Math.round(Number(rawAmount));
    if (!Number.isFinite(amount) || amount < 0) {
      throw new CheckoutError("VALIDATION_ERROR", `Invalid amount for order ${orderId}.`, {
        field: `amounts_paise.${orderId}`,
      });
    }
    amounts[orderId] = amount;
  }
  const total = Object.values(amounts).reduce((sum, value) => sum + value, 0);

  const result = await pg.transaction(async (trx: any) => {
    const rows = rowsOf<CodRemittanceRow>(
      await trx.raw(`select * from "cod_remittance" where id = ? for update`, [remittanceId])
    );
    const remittance = rows[0];
    if (!remittance) {
      throw new CheckoutError("NOT_FOUND", "Remittance batch not found.");
    }
    if (remittance.status === "reconciled") {
      const linked = rowsOf<{ order_id: string; amount_paise: number }>(
        await trx.raw(
          `select order_id, amount_paise from "cod_remittance_order" where remittance_id = ?`,
          [remittanceId]
        )
      );
      const linkedIds = new Set(linked.map((row) => row.order_id));
      const same =
        linkedIds.size === orderIds.length && orderIds.every((id) => linkedIds.has(id));
      if (same) {
        return { remittance, orders: linked, already: true };
      }
      throw new CheckoutError("CONFLICT", "This remittance batch is already reconciled.", {
        reason: "already_reconciled",
      });
    }
    if (Number(remittance.amount_paise) !== total) {
      throw new CheckoutError(
        "UNPROCESSABLE",
        "The matched order amounts must equal the remittance amount.",
        {
          reason: "remittance_amount_mismatch",
          expected_paise: Number(remittance.amount_paise),
          provided_paise: total,
          difference_paise: total - Number(remittance.amount_paise),
        }
      );
    }
    const alreadyLinked = rowsOf<{ order_id: string; remittance_id: string }>(
      await trx.raw(
        `select order_id, remittance_id from "cod_remittance_order" where order_id = any(?::text[])`,
        [orderIds]
      )
    );
    const conflict = alreadyLinked.find((row) => row.remittance_id !== remittanceId);
    if (conflict) {
      throw new CheckoutError(
        "CONFLICT",
        `Order ${conflict.order_id} is already linked to another remittance batch.`,
        { reason: "order_already_reconciled", order_id: conflict.order_id }
      );
    }
    for (const orderId of orderIds) {
      await trx.raw(
        `insert into "cod_remittance_order" (remittance_id, order_id, amount_paise)
         values (?, ?, ?)
         on conflict (remittance_id, order_id) do update set amount_paise = excluded.amount_paise`,
        [remittanceId, orderId, amounts[orderId]]
      );
    }
    await trx.raw(
      `update "order_operations"
          set cod_status = 'settled', updated_at = now()
        where order_id = any(?::text[]) and payment_method = 'cod'`,
      [orderIds]
    );
    const updated = rowsOf<CodRemittanceRow>(
      await trx.raw(
        `update "cod_remittance"
            set status = 'reconciled', reconciled_by = ?, reconciled_at = now()
          where id = ? returning *`,
        [input.actorUserId, remittanceId]
      )
    );
    return {
      remittance: updated[0] ?? remittance,
      orders: orderIds.map((orderId) => ({ order_id: orderId, amount_paise: amounts[orderId] })),
      already: false,
    };
  });

  return {
    remittance: serializeRemittance(result.remittance, result.orders),
    already_reconciled: result.already,
  };
}
