import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { enrichProductById } from "../lib/search-enrichment";
import { getPg, rowsOf } from "../lib/pg";

/**
 * Keeps `search_document` fresh when products or variants change
 * (`SEARCH_SPEC.md` §9 triggers). Lightweight variant changes (price, stock,
 * grade, battery, warranty) update denormalized columns without re-embedding
 * because the embedding text fingerprint is unchanged.
 */
export default async function searchEnrichmentHandler({
  event,
  container,
}: SubscriberArgs<{ id?: string }>) {
  const eventName = String(event?.name ?? "");
  const directId = (event?.data as any)?.id ? String((event.data as any).id) : undefined;
  if (!directId) return;

  let productId: string | undefined = directId;
  // Variant events carry the variant id; resolve it back to the product.
  if (eventName.startsWith("product-variant")) {
    try {
      const pg = getPg(container);
      const rows = rowsOf(
        await pg.raw(`select product_id from "product_variant" where id = ?`, [directId])
      );
      productId = rows[0]?.product_id ? String(rows[0].product_id) : undefined;
    } catch (error: any) {
      console.warn(`[search] could not resolve product for variant ${directId}: ${error?.message}`);
      return;
    }
  }
  if (!productId) return;

  try {
    const outcome = await enrichProductById(container, productId, { force: false });
    if (!outcome.indexed && outcome.error) {
      console.warn(`[search] enrichment for ${productId} did not index: ${outcome.error}`);
    }
  } catch (error: any) {
    console.error(`[search] subscriber enrichment failed for ${productId}: ${error?.message}`);
  }
}

export const config: SubscriberConfig = {
  event: [
    "product.created",
    "product.updated",
    "product.deleted",
    "product-variant.created",
    "product-variant.updated",
    "product-variant.deleted",
  ],
  context: {
    subscriberId: "klarone-search-enrichment",
  },
};
