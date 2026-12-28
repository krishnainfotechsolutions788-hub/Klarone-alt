import type { MedusaContainer } from "@medusajs/framework/types";
import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows";
import { getPg, rowsOf } from "./pg";

export interface CodAutoCancelResult {
  scanned: number;
  cancelled: string[];
  errors: { order_id: string; error: string }[];
}

/**
 * Auto-cancels COD orders past the confirmation SLA and releases their stock
 * reservations (`PAYMENT_SPEC.md` §7.2, `cod_status = pending_confirmation` ->
 * `cancelled`). Safe to run repeatedly.
 */
export async function processCodAutoCancellations(
  container: MedusaContainer,
  now: Date = new Date()
): Promise<CodAutoCancelResult> {
  const pg = getPg(container);
  const due = rowsOf<{ order_id: string }>(
    await pg.raw(
      `select oo.order_id
         from "order_operations" oo
         join "order" o on o.id = oo.order_id
        where oo.payment_method = 'cod'
          and oo.cod_status = 'pending_confirmation'
          and oo.confirmation_due_at is not null
          and oo.confirmation_due_at < ?
          and o.canceled_at is null
        order by oo.confirmation_due_at asc
        limit 50`,
      [now]
    )
  );
  const result: CodAutoCancelResult = {
    scanned: due.length,
    cancelled: [],
    errors: [],
  };
  for (const row of due) {
    try {
      await cancelOrderWorkflow(container).run({
        input: { order_id: row.order_id },
      });
      await pg.raw(
        `update "order_operations"
            set cod_status = 'cancelled',
                notes = coalesce(notes || E'\n', '') || ?,
                updated_at = now()
          where order_id = ?`,
        ["Auto-cancelled: COD confirmation SLA expired.", row.order_id]
      );
      result.cancelled.push(row.order_id);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push({ order_id: row.order_id, error: message.slice(0, 300) });
      console.error(`[cod-auto-cancel] failed for ${row.order_id}: ${message}`);
    }
  }
  return result;
}
