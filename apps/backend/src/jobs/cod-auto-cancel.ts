import type { MedusaContainer } from "@medusajs/framework/types";
import { processCodAutoCancellations } from "../lib/cod-jobs";

/**
 * COD confirmation SLA sweep: auto-cancels `pending_confirmation` COD orders
 * past `confirmation_due_at` and releases reserved stock (`PAYMENT_SPEC.md`
 * §7.2). Runs every 15 minutes (OD-X06 provisional in-process schedule).
 */
export const config = {
  name: "klarone-cod-auto-cancel",
  schedule: "*/15 * * * *",
};

export default async function codAutoCancelJob(container: MedusaContainer) {
  const result = await processCodAutoCancellations(container);
  if (result.scanned > 0) {
    console.log(
      `[cod-auto-cancel] scanned=${result.scanned} cancelled=${result.cancelled.length} errors=${result.errors.length}`
    );
  }
  return result;
}
