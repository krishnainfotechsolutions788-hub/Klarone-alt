import type { CatalogCollection, CatalogProduct, UseCase } from "./catalog.js";
import { CATALOG_COLLECTIONS, USE_CASES } from "./catalog.js";

/**
 * Pure catalog filter/sort/facet helpers shared by the storefront server
 * components and tests. All money values (`price_min`, `price_max`) are
 * integer **paise**; URL query params are written in whole rupees for readable
 * links (`?price_max=30000` = ₹30,000) and converted by `parseCatalogFilters`.
 */

export type CatalogSort =
  | "featured"
  | "price_asc"
  | "price_desc"
  | "battery_desc"
  | "newest";

export const CATALOG_SORT_OPTIONS: { value: CatalogSort; label: string }[] = [
  { value: "featured", label: "Recommended" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "battery_desc", label: "Battery health: high to low" },
  { value: "newest", label: "Newest arrivals" },
];

export interface CatalogFilters {
  collection?: string;
  use_case?: UseCase[];
  brand?: string[];
  grade?: string[];
  /** Integer paise. */
  price_min?: number;
  /** Integer paise. */
  price_max?: number;
  ram_gb?: number[];
  storage_gb?: number[];
  cpu_brand?: string[];
  gpu_type?: "integrated" | "dedicated";
  battery_min?: number;
  warranty_min?: number;
  screen_min?: number;
  screen_max?: number;
  weight_max?: number;
  in_stock_only?: boolean;
  sort?: CatalogSort;
  page?: number;
  page_size?: number;
}

export interface CatalogFiltersSingle {
  collection?: string;
  use_case?: UseCase;
  brand?: string;
  grade?: string;
  /** Integer paise. */
  price_min?: number;
  /** Integer paise. */
  price_max?: number;
  ram_gb?: number;
  storage_gb?: number;
  cpu_brand?: string;
  gpu_type?: "integrated" | "dedicated";
  battery_min?: number;
  warranty_min?: number;
  screen_min?: number;
  screen_max?: number;
  weight_max?: number;
  in_stock_only?: boolean;
  sort?: CatalogSort;
  page?: number;
  page_size?: number;
}

export interface FacetCount {
  value: string;
  label: string;
  count: number;
}

export interface CatalogFacets {
  brand: FacetCount[];
  grade: FacetCount[];
  ram_gb: FacetCount[];
  storage_gb: FacetCount[];
  cpu_brand: FacetCount[];
  use_case: FacetCount[];
}

export interface FilteredCatalogResult {
  products: CatalogProduct[];
  total: number;
  page: number;
  page_count: number;
  page_size: number;
  facets: CatalogFacets;
}

type ParamValue = string | string[] | undefined;
export type SearchParamsRecord = Record<string, ParamValue>;

function first(value: ParamValue): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value?.trim() || undefined;
}

function all(value: ParamValue): string[] {
  if (!value) return [];
  const raw = Array.isArray(value) ? value : [value];
  return raw.flatMap((item) => item.split(",")).map((item) => item.trim()).filter(Boolean);
}

function numberOrUndefined(value: ParamValue): number | undefined {
  const raw = first(value);
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function intList(value: ParamValue): number[] {
  return all(value)
    .map((item) => Number(item))
    .filter((item) => Number.isInteger(item));
}

function rupeesToPaise(value: number | undefined): number | undefined {
  if (value === undefined) return undefined;
  return Math.max(0, Math.round(value * 100));
}

export const DEFAULT_PAGE_SIZE = 12;

/**
 * Reads PLP URL state. Query params:
 * `use_case`, `brand`, `grade`, `price_min`/`price_max` (rupees),
 * `ram_gb`, `storage_gb`, `cpu_brand`, `gpu_type`, `battery_min`,
 * `warranty_min`, `screen_min`, `screen_max`, `weight_max`, `in_stock=1`,
 * `sort`, `page`, `page_size`.
 */
export function parseCatalogFilters(
  searchParams: SearchParamsRecord,
  base: Partial<CatalogFilters> = {}
): CatalogFilters {
  const sortRaw = first(searchParams.sort);
  const sort: CatalogSort = CATALOG_SORT_OPTIONS.some((option) => option.value === sortRaw)
    ? (sortRaw as CatalogSort)
    : "featured";

  const useCaseValues = all(searchParams.use_case).filter((tag): tag is UseCase =>
    (USE_CASES as readonly string[]).includes(tag)
  );
  const grade = all(searchParams.grade).map((gradeCode) => gradeCode.toUpperCase());
  const gpuRaw = first(searchParams.gpu_type);
  const gpu_type = gpuRaw === "integrated" || gpuRaw === "dedicated" ? gpuRaw : undefined;
  const pageRaw = numberOrUndefined(searchParams.page);
  const page = pageRaw && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const pageSizeRaw = numberOrUndefined(searchParams.page_size);
  const priceMin = rupeesToPaise(numberOrUndefined(searchParams.price_min));
  const priceMax = rupeesToPaise(numberOrUndefined(searchParams.price_max));

  return {
    ...base,
    collection: first(searchParams.collection) ?? base.collection,
    use_case: useCaseValues.length ? useCaseValues : (base.use_case ?? []),
    brand: all(searchParams.brand),
    grade,
    price_min: priceMin ?? base.price_min,
    price_max: priceMax ?? base.price_max,
    ram_gb: intList(searchParams.ram_gb),
    storage_gb: intList(searchParams.storage_gb),
    cpu_brand: all(searchParams.cpu_brand).map((item) => item.toLowerCase()),
    gpu_type,
    battery_min: numberOrUndefined(searchParams.battery_min),
    warranty_min: numberOrUndefined(searchParams.warranty_min),
    screen_min: numberOrUndefined(searchParams.screen_min),
    screen_max: numberOrUndefined(searchParams.screen_max),
    weight_max: numberOrUndefined(searchParams.weight_max),
    in_stock_only: first(searchParams.in_stock) === "1",
    sort,
    page,
    page_size:
      pageSizeRaw && pageSizeRaw > 0 ? Math.min(Math.floor(pageSizeRaw), 48) : DEFAULT_PAGE_SIZE,
  };
}

export function resolveCollection(handle: string): CatalogCollection | undefined {
  return CATALOG_COLLECTIONS.find((collection) => collection.handle === handle);
}

export function collectionFilter(handle: string | undefined): {
  useCase?: UseCase;
  maxPricePaise?: number;
} {
  if (!handle) return {};
  const collection = resolveCollection(handle);
  if (!collection) return {};
  return {
    ...(collection.useCase ? { useCase: collection.useCase } : {}),
    ...(collection.maxPricePaise !== undefined ? { maxPricePaise: collection.maxPricePaise } : {}),
  };
}

/** Variants that can currently be bought (active + in stock). */
export function buyableVariants(product: CatalogProduct) {
  return product.variants.filter((variant) => variant.is_active && variant.in_stock);
}

/** Lowest buyable variant price in paise (falls back to lowest active variant). */
export function displayPricePaise(product: CatalogProduct): number {
  const buyable = buyableVariants(product);
  if (buyable.length > 0) return Math.min(...buyable.map((variant) => variant.price_paise));
  const active = product.variants.filter((variant) => variant.is_active);
  if (active.length > 0) return Math.min(...active.map((variant) => variant.price_paise));
  return product.min_price_paise;
}

/** Lowest MRP among buyable variants (used for "MRP ₹x" only when discounted). */
export function displayMrpPaise(product: CatalogProduct): number | null {
  const buyable = buyableVariants(product);
  const source = buyable.length > 0 ? buyable : product.variants.filter((v) => v.is_active);
  const mrps = source
    .map((variant) => variant.mrp_paise)
    .filter((value): value is number => value !== null && value > 0);
  if (mrps.length === 0) return null;
  return Math.min(...mrps);
}

function matchesCollection(product: CatalogProduct, collectionHandle: string | undefined): boolean {
  if (!collectionHandle) return true;
  const collection = resolveCollection(collectionHandle);
  if (!collection) return false;
  if (collection.useCase) return product.use_case_tags.includes(collection.useCase);
  if (collection.maxPricePaise !== undefined) {
    return displayPricePaise(product) <= collection.maxPricePaise;
  }
  return true;
}

type FacetDimension =
  | "use_case"
  | "brand"
  | "grade"
  | "price"
  | "ram_gb"
  | "storage_gb"
  | "cpu_brand"
  | "gpu_type"
  | "battery_min"
  | "warranty_min"
  | "screen"
  | "weight_max"
  | "in_stock_only";

function passesFilters(
  product: CatalogProduct,
  filters: CatalogFilters,
  ignore?: FacetDimension
): boolean {
  if (!matchesCollection(product, filters.collection)) return false;

  const useCases = filters.use_case ?? [];
  const brands = filters.brand ?? [];
  const grades = filters.grade ?? [];
  const ramOptions = filters.ram_gb ?? [];
  const storageOptions = filters.storage_gb ?? [];
  const cpuBrands = filters.cpu_brand ?? [];

  if (ignore !== "use_case" && useCases.length > 0) {
    if (!useCases.some((tag) => product.use_case_tags.includes(tag))) return false;
  }
  if (ignore !== "brand" && brands.length > 0) {
    if (!brands.some((brand) => brand.toLowerCase() === product.brand.toLowerCase())) {
      return false;
    }
  }
  if (ignore !== "grade" && grades.length > 0) {
    if (
      !product.variants.some(
        (variant) => variant.is_active && grades.includes(variant.grade_code)
      )
    ) {
      return false;
    }
  }
  if (ignore !== "price" && (filters.price_min !== undefined || filters.price_max !== undefined)) {
    const price = displayPricePaise(product);
    if (filters.price_min !== undefined && price < filters.price_min) return false;
    if (filters.price_max !== undefined && price > filters.price_max) return false;
  }
  if (ignore !== "ram_gb" && ramOptions.length > 0) {
    if (!ramOptions.includes(product.specs.ram_gb)) return false;
  }
  if (ignore !== "storage_gb" && storageOptions.length > 0) {
    if (!storageOptions.includes(product.specs.storage_gb)) return false;
  }
  if (ignore !== "cpu_brand" && cpuBrands.length > 0) {
    if (!cpuBrands.includes(product.specs.cpu_brand.toLowerCase())) return false;
  }
  if (ignore !== "gpu_type" && filters.gpu_type) {
    if (product.specs.gpu_type !== filters.gpu_type) return false;
  }
  if (ignore !== "battery_min" && filters.battery_min !== undefined) {
    const batteries = product.variants
      .filter((variant) => variant.is_active)
      .map((variant) => variant.battery_health_pct);
    if (batteries.length === 0 || Math.max(...batteries) < filters.battery_min) return false;
  }
  if (ignore !== "warranty_min" && filters.warranty_min !== undefined) {
    const warranties = product.variants
      .filter((variant) => variant.is_active)
      .map((variant) => variant.warranty_months);
    if (warranties.length === 0 || Math.max(...warranties) < filters.warranty_min) return false;
  }
  if (ignore !== "screen" && (filters.screen_min !== undefined || filters.screen_max !== undefined)) {
    if (filters.screen_min !== undefined && product.specs.screen_size_in < filters.screen_min) {
      return false;
    }
    if (filters.screen_max !== undefined && product.specs.screen_size_in > filters.screen_max) {
      return false;
    }
  }
  if (ignore !== "weight_max" && filters.weight_max !== undefined) {
    if (product.specs.weight_kg > filters.weight_max) return false;
  }
  if (ignore !== "in_stock_only" && filters.in_stock_only && !product.in_stock) return false;
  return true;
}

export function sortCatalogProducts(
  products: CatalogProduct[],
  sort: CatalogSort = "featured"
): CatalogProduct[] {
  const rate = (product: CatalogProduct): number => {
    let score = 0;
    if (product.in_stock) score += 4;
    if (product.badges.includes("bestseller")) score += 3;
    if (product.badges.includes("new")) score += 2;
    if (product.max_battery_health_pct >= 88) score += 1;
    return score;
  };
  const sorted = [...products];
  switch (sort) {
    case "price_asc":
      return sorted.sort((a, b) => displayPricePaise(a) - displayPricePaise(b));
    case "price_desc":
      return sorted.sort((a, b) => displayPricePaise(b) - displayPricePaise(a));
    case "battery_desc":
      return sorted.sort((a, b) => b.max_battery_health_pct - a.max_battery_health_pct);
    case "newest":
      return sorted.sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""));
    case "featured":
    default:
      return sorted.sort((a, b) => {
        const scoreDiff = rate(b) - rate(a);
        if (scoreDiff !== 0) return scoreDiff;
        return displayPricePaise(a) - displayPricePaise(b);
      });
  }
}

function countBy(
  products: CatalogProduct[],
  valuesOf: (product: CatalogProduct) => string[],
  label: (value: string) => string = (value) => value
): FacetCount[] {
  const counts = new Map<string, number>();
  for (const product of products) {
    for (const value of new Set(valuesOf(product))) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([value, count]) => ({ value, label: label(value), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function filterCatalog(
  products: CatalogProduct[],
  filters: CatalogFilters
): FilteredCatalogResult {
  const matched = products.filter((product) => passesFilters(product, filters));
  const sorted = sortCatalogProducts(matched, filters.sort);
  const total = sorted.length;
  const pageSize = filters.page_size ?? 12;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
  const pageProducts = sorted.slice((page - 1) * pageSize, page * pageSize);

  const facetSource = (dimension: FacetDimension) =>
    products.filter((product) => passesFilters(product, filters, dimension));

  const facets: CatalogFacets = {
    brand: countBy(facetSource("brand"), (product) => [product.brand]),
    grade: countBy(
      facetSource("grade"),
      (product) =>
        product.variants.filter((variant) => variant.is_active).map((variant) => variant.grade_code),
      (code) => `Grade ${code}`
    ),
    ram_gb: countBy(
      facetSource("ram_gb"),
      (product) => [String(product.specs.ram_gb)],
      (value) => `${value} GB RAM`
    ),
    storage_gb: countBy(
      facetSource("storage_gb"),
      (product) => [String(product.specs.storage_gb)],
      (value) => `${value} GB storage`
    ),
    cpu_brand: countBy(
      facetSource("cpu_brand"),
      (product) => [product.specs.cpu_brand.toLowerCase()],
      (value) => value.charAt(0).toUpperCase() + value.slice(1)
    ),
    use_case: countBy(
      facetSource("use_case"),
      (product) => product.use_case_tags,
      (value) => value.charAt(0).toUpperCase() + value.slice(1)
    ),
  };

  return {
    products: pageProducts,
    total,
    page,
    page_count: pageCount,
    page_size: pageSize,
    facets,
  };
}

export interface CollectionProductsOptions {
  brand?: string;
  limit?: number;
}

/** Products in the given collection (or brand row); used for collection pages/rows. */
export function productsForCollection(
  products: CatalogProduct[],
  handle: string,
  options: CollectionProductsOptions = {}
): CatalogProduct[] {
  const collection = resolveCollection(handle);
  return products
    .filter((product) => {
      if (options.brand && product.brand.toLowerCase() !== options.brand.toLowerCase()) {
        return false;
      }
      if (!collection) return true;
      if (collection.useCase) return product.use_case_tags.includes(collection.useCase);
      if (collection.maxPricePaise !== undefined) {
        return displayPricePaise(product) <= collection.maxPricePaise;
      }
      return true;
    })
    .sort((a, b) => displayPricePaise(a) - displayPricePaise(b))
    .slice(0, options.limit ?? 1000);
}

/** Related products: same use case first, then same brand, excluding the current one. */
export function relatedProducts(
  products: CatalogProduct[],
  current: CatalogProduct,
  limit = 4
): CatalogProduct[] {
  const scored = products
    .filter((product) => product.id !== current.id)
    .map((product) => {
      let score = 0;
      const sharedUseCases = product.use_case_tags.filter((tag) =>
        current.use_case_tags.includes(tag)
      ).length;
      score += sharedUseCases * 3;
      if (product.brand.toLowerCase() === current.brand.toLowerCase()) score += 2;
      if (product.badges.includes("bestseller")) score += 1;
      return { product, score };
    })
    .sort((a, b) => b.score - a.score || displayPricePaise(a.product) - displayPricePaise(b.product));
  return scored.slice(0, limit).map((entry) => entry.product);
}
