import type { MedusaContainer } from "@medusajs/framework/types";
import type { ExecArgs } from "@medusajs/framework/types";
import { enrichAllProducts } from "../lib/search-enrichment";

/**
 * Backfills/rebuilds `search_document` for every catalog product.
 * Run with: `pnpm --filter @klarone/backend search:reindex`
 */
export default async function searchReindex({ container }: { container: MedusaContainer } | ExecArgs) {
  const report = await enrichAllProducts(container, { force: false });
  console.log(
    `Search reindex complete: ${report.indexed}/${report.total} indexed, ${report.embedded} embedded, ${report.failed} failed.`
  );
  for (const item of report.items) {
    if (item.status === "failed") {
      console.log(`  FAILED ${item.handle ?? item.product_id}: ${item.error}`);
    }
  }
}
