import "server-only";
import {
  CatalogResponse,
  CatalogProduct,
  CatalogGrade,
} from "@klarone/shared";

function readConfig() {
  const backendUrl = process.env.MEDUSA_BACKEND_URL?.replace(/\/+$/, "") ?? "";
  const internalKey = process.env.KLARONE_INTERNAL_KEY ?? "";
  const publishableKey = process.env.MEDUSA_PUBLISHABLE_KEY ?? "";

  if (!backendUrl || !internalKey || !publishableKey) {
    throw new Error(
      "MEDUSA_BACKEND_URL, MEDUSA_PUBLISHABLE_KEY and KLARONE_INTERNAL_KEY must be set in server env"
    );
  }

  return { backendUrl, internalKey, publishableKey };
}

async function fetchInternal<T>(
  path: string,
  init?: RequestInit,
  tags: string[] = ["catalog"]
): Promise<T> {
  const { backendUrl, internalKey, publishableKey } = readConfig();
  const url = `${backendUrl}${path}`;
  const res = await fetch(url, {
    ...init,
    cache: "force-cache",
    headers: {
      "Content-Type": "application/json",
      "x-publishable-api-key": publishableKey,
      "x-klarone-internal-key": internalKey,
      ...(init?.headers ?? {}),
    },
    next: { tags, revalidate: 300 },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Medusa internal error ${res.status}: ${text}`);
  }
  return res.json();
}

export async function getCatalog(): Promise<CatalogResponse> {
  return fetchInternal<CatalogResponse>("/store/refurb/products", undefined, ["catalog"]);
}

export async function getProduct(handle: string): Promise<{ product: CatalogProduct; grades: CatalogGrade[] }> {
  return fetchInternal<{ product: CatalogProduct; grades: CatalogGrade[] }>(
    `/store/refurb/products/${encodeURIComponent(handle)}`,
    undefined,
    ["catalog", getProductTag(handle)]
  );
}

export function getProductTag(handle: string): string {
  return `product:${handle}`;
}

export function getCollectionTag(handle: string): string {
  return `collection:${handle}`;
}
