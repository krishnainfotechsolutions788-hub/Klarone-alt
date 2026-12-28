import type { ExecArgs } from "@medusajs/framework/types";
import { processCodAutoCancellations } from "../lib/cod-jobs";

/**
 * Manual run of the COD confirmation SLA sweep (also scheduled by
 * `src/jobs/cod-auto-cancel.ts`). Safe to run repeatedly.
 */
export default async function codAutoCancel({ container }: ExecArgs) {
  const result = await processCodAutoCancellations(container);
  console.log(JSON.stringify(result, null, 2));
}
