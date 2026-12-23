import type { MedusaContainer } from "@medusajs/framework/types";
import { enrichStaleProducts } from "../lib/search-enrichment";

/**
 * Nightly stale check (`SEARCH_SPEC.md` §9, OD-X06 provisional schedule):
 * retries pending/failed/missing search documents and surfaces anything that
 * missed an event. Runs at 02:30 IST (21:00 UTC).
 */
export const config = {
  name: "klarone-search-enrichment-stale",
  schedule: "0 21 * * *",
};

export default async function searchEnrichmentJob(container: MedusaContainer) {
  const report = await enrichStaleProducts(container);
  if (report.total > 0) {
    console.log(
      `[search] nightly stale enrichment: ${report.indexed}/${report.total} indexed, ${report.failed} failed`
    );
  }
  return report;
}
