import Medusa from "@medusajs/js-sdk";

export interface StoreProductSummary {
  id: string;
  title: string;
  handle: string | null;
  thumbnail: string | null;
}

export interface ProductListResult {
  products: StoreProductSummary[];
  error: string | null;
}

export function isMedusaConfigured(): boolean {
  return Boolean(
    process.env.MEDUSA_BACKEND_URL && process.env.MEDUSA_PUBLISHABLE_KEY
  );
}

/**
 * Walking-skeleton read path (`TECH_SPEC.md` §7.1): server-side call to the
 * Medusa Store API with the publishable key. Never throws — the page renders
 * an honest empty state when the backend is not connected yet.
 */
export async function listProducts(limit = 12): Promise<ProductListResult> {
  const baseUrl = process.env.MEDUSA_BACKEND_URL?.replace(/\/+$/, "");
  const publishableKey = process.env.MEDUSA_PUBLISHABLE_KEY;

  if (!baseUrl || !publishableKey) {
    return {
      products: [],
      error:
        "Medusa is not configured yet. Set MEDUSA_BACKEND_URL and MEDUSA_PUBLISHABLE_KEY to connect the catalog.",
    };
  }

  try {
    const sdk = new Medusa({ baseUrl, publishableKey });
    const { products } = await sdk.store.product.list({ limit });

    return {
      products: products.map((product) => ({
        id: product.id,
        title: product.title,
        handle: product.handle ?? null,
        thumbnail: product.thumbnail ?? null,
      })),
      error: null,
    };
  } catch (error) {
    return {
      products: [],
      error:
        error instanceof Error
          ? `Could not reach the Medusa backend: ${error.message}`
          : "Could not reach the Medusa backend.",
    };
  }
}
