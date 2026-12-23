import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  POPULAR_SEARCHES,
  SEARCH_BUDGET_BANDS,
  SEARCH_SORTS,
  formatFacetValue,
  normalizeSearchQuery,
  parseSearchQuery,
  type CatalogProduct,
  type ParsedSearchQuery,
  type SearchConstraintLabel,
  type SearchFacetValue,
  type SearchFacets,
  type SearchProduct,
  type SearchProductSpecs,
  type SearchQueryFilters,
  type SearchRelaxation,
  type SearchResponse,
  type SearchSort,
  type SearchSynonymRow,
} from "@klarone/shared";
import { loadCatalog } from "./catalog-reader";
import { embedQuery, vectorLiteral } from "./embeddings";
import { getPg, rowsOf } from "./pg";

// Tunable ranking constants (OD-S02). Change only with an eval run.
export const RRF_K = 60;
export const RRF_WEIGHT_KEYWORD = 1.0;
export const RRF_WEIGHT_SEMANTIC = 0.8;
export const RRF_WEIGHT_TRIGRAM = 0.6;
export const TRIGRAM_THRESHOLD = 0.34;
export const SEMANTIC_THRESHOLD = 0.42;
export const MAX_LIMIT = 100;
export const MAX_OFFSET = 200; // OD-S09 provisional deep-pagination cap
export const SEARCH_CACHE_TTL_SECONDS = Number(process.env.SEARCH_CACHE_TTL_SECONDS || 120);

export interface SearchEngineParams extends SearchQueryFilters {
  q?: string;
  sort?: SearchSort;
  facets?: boolean;
  limit?: number;
  offset?: number;
  session_hash?: string;
  log?: boolean;
  cache?: boolean;
}

interface DocRow {
  product_id: string;
  title: string;
  brand: string;
  model: string;
  category_handles: string[];
  search_summary: string;
  use_case_tags: string[];
  specs: Record<string, any>;
  min_price_paise: number;
  in_stock: boolean;
  max_battery_health_pct: number;
  min_grade_rank: number;
  warranty_months: number;
  index_version: number;
  updated_at: string | Date;
}

interface ChannelRanks {
  keyword: Map<string, number>;
  trigram: Map<string, number>;
  semantic: Map<string, number>;
}

// ---------------------------------------------------------------------------
// Filter merging, constraint description and relaxation
// ---------------------------------------------------------------------------

function mergeExplicitFilters(parsed: ParsedSearchQuery, params: SearchEngineParams): SearchQueryFilters {
  const filters: SearchQueryFilters = { ...parsed.filters };
  const replace = <K extends keyof SearchQueryFilters>(key: K, value: SearchQueryFilters[K] | undefined) => {
    if (value === undefined) return;
    if (Array.isArray(value) && value.length === 0) return;
    filters[key] = value;
  };
  replace("brands", params.brands);
  replace("cpu_brand", params.cpu_brand);
  replace("cpu_family", params.cpu_family);
  if (params.gpu_type !== undefined) filters.gpu_type = params.gpu_type;
  if (params.gpu_model_contains !== undefined) filters.gpu_model_contains = params.gpu_model_contains;
  replace("storage_type", params.storage_type);
  replace("os", params.os);
  replace("ram_gb", params.ram_gb);
  replace("storage_gb", params.storage_gb);
  if (params.ram_min_gb !== undefined) filters.ram_min_gb = params.ram_min_gb;
  if (params.storage_min_gb !== undefined) filters.storage_min_gb = params.storage_min_gb;
  if (params.min_price_paise !== undefined) filters.min_price_paise = params.min_price_paise;
  if (params.max_price_paise !== undefined) filters.max_price_paise = params.max_price_paise;
  if (params.battery_min_pct !== undefined) filters.battery_min_pct = params.battery_min_pct;
  if (params.battery_max_pct !== undefined) filters.battery_max_pct = params.battery_max_pct;
  replace("battery_health_band", params.battery_health_band);
  if (params.warranty_min_months !== undefined) filters.warranty_min_months = params.warranty_min_months;
  if (params.screen_min_in !== undefined) filters.screen_min_in = params.screen_min_in;
  if (params.screen_max_in !== undefined) filters.screen_max_in = params.screen_max_in;
  replace("screen_size_in", params.screen_size_in);
  if (params.weight_max_kg !== undefined) filters.weight_max_kg = params.weight_max_kg;
  if (params.weight_min_kg !== undefined) filters.weight_min_kg = params.weight_min_kg;
  replace("portability", params.portability);
  replace("budget_band", params.budget_band);
  replace("grade", params.grade?.map((value) => String(value).toUpperCase()));
  replace("use_cases", params.use_cases?.map((value) => String(value).toLowerCase()));
  if (params.in_stock_only === false) filters.in_stock_only = false;
  else if (params.in_stock_only === true && filters.in_stock_only === undefined) filters.in_stock_only = true;
  if (filters.in_stock_only === undefined) filters.in_stock_only = true;
  return filters;
}

function formatRupees(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;
}

const BATTERY_BAND_LABELS: Record<string, string> = {
  "90-plus": "90%+",
  "80-89": "80–89%",
  "70-79": "70–79%",
  "below-70": "Below 70%",
};

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function describeConstraints(filters: SearchQueryFilters): SearchConstraintLabel[] {
  const labels: SearchConstraintLabel[] = [];
  for (const tag of filters.use_cases ?? []) {
    labels.push({ key: `use_case:${tag}`, label: `use case "${tag}"` });
  }
  for (const brand of filters.brands ?? []) {
    labels.push({ key: `brand:${brand}`, label: String(brand) });
  }
  if (filters.max_price_paise !== undefined) {
    labels.push({ key: "max_price", label: `under ${formatRupees(filters.max_price_paise)}` });
  }
  if (filters.min_price_paise !== undefined) {
    labels.push({ key: "min_price", label: `above ${formatRupees(filters.min_price_paise)}` });
  }
  if (filters.ram_min_gb !== undefined) {
    labels.push({ key: "ram_min", label: `${filters.ram_min_gb} GB+ RAM` });
  }
  for (const value of filters.ram_gb ?? []) {
    labels.push({ key: `ram_gb:${value}`, label: `${value} GB RAM` });
  }
  if (filters.storage_min_gb !== undefined) {
    labels.push({ key: "storage_min", label: `${filters.storage_min_gb} GB+ storage` });
  }
  for (const value of filters.storage_gb ?? []) {
    labels.push({ key: `storage_gb:${value}`, label: `${value} GB storage` });
  }
  for (const value of filters.storage_type ?? []) {
    labels.push({ key: `storage_type:${value}`, label: String(value) });
  }
  if (filters.gpu_model_contains) {
    labels.push({ key: "gpu_model", label: `GPU "${filters.gpu_model_contains.toUpperCase()}"` });
  }
  if (filters.gpu_type) {
    labels.push({ key: "gpu_type", label: `${filters.gpu_type} graphics` });
  }
  for (const value of filters.cpu_brand ?? []) {
    labels.push({ key: `cpu_brand:${value}`, label: `${titleCase(value)} processor` });
  }
  for (const value of filters.cpu_family ?? []) {
    labels.push({ key: `cpu_family:${value}`, label: `${titleCase(value)} processor` });
  }
  for (const value of filters.os ?? []) {
    labels.push({ key: `os:${value}`, label: value.toLowerCase() === "macos" ? "macOS" : titleCase(value) });
  }
  for (const value of filters.grade ?? []) {
    labels.push({ key: `grade:${value}`, label: `Grade ${value}` });
  }
  if (filters.battery_min_pct !== undefined) {
    labels.push({ key: "battery_min", label: `${filters.battery_min_pct}%+ battery health` });
  }
  if (filters.battery_max_pct !== undefined) {
    labels.push({ key: "battery_max", label: `up to ${filters.battery_max_pct}% battery health` });
  }
  if (filters.warranty_min_months !== undefined) {
    labels.push({ key: "warranty_min", label: `${filters.warranty_min_months}+ month warranty` });
  }
  if (filters.screen_min_in !== undefined || filters.screen_max_in !== undefined) {
    labels.push({
      key: "screen",
      label: `${filters.screen_min_in ?? 0}–${filters.screen_max_in ?? 20} inch`,
    });
  }
  for (const value of filters.screen_size_in ?? []) {
    labels.push({ key: `screen_size:${value}`, label: `${value} inch` });
  }
  if (filters.weight_max_kg !== undefined) {
    labels.push({ key: "weight_max", label: `under ${filters.weight_max_kg} kg` });
  }
  if (filters.weight_min_kg !== undefined) {
    labels.push({ key: "weight_min", label: `${filters.weight_min_kg}+ kg` });
  }
  for (const value of filters.portability ?? []) {
    labels.push({ key: `portability:${value}`, label: titleCase(value) });
  }
  for (const value of filters.budget_band ?? []) {
    const band = SEARCH_BUDGET_BANDS.find((item) => item.value === value);
    labels.push({ key: `budget_band:${value}`, label: band?.label ?? value });
  }
  for (const value of filters.battery_health_band ?? []) {
    labels.push({
      key: `battery_health_band:${value}`,
      label: BATTERY_BAND_LABELS[value] ?? value,
    });
  }
  return labels;
}

export function dropConstraint(filters: SearchQueryFilters, key: string): SearchQueryFilters {
  const next: SearchQueryFilters = { ...filters };
  const [group, ...rest] = key.split(":");
  const value = rest.join(":");
  const without = <T,>(list: T[] | undefined, predicate: (item: T) => boolean): T[] | undefined => {
    if (!list) return list;
    const filtered = list.filter((item) => !predicate(item));
    return filtered.length > 0 ? filtered : undefined;
  };
  switch (group) {
    case "use_case":
      next.use_cases = without(next.use_cases, (item) => item === value);
      break;
    case "brand":
      next.brands = without(next.brands, (item) => String(item).toLowerCase() === value.toLowerCase());
      break;
    case "cpu_brand":
      next.cpu_brand = without(next.cpu_brand, (item) => item === value);
      break;
    case "cpu_family":
      next.cpu_family = without(next.cpu_family, (item) => item === value);
      break;
    case "storage_type":
      next.storage_type = without(next.storage_type, (item) => item === value);
      break;
    case "os":
      next.os = without(next.os, (item) => item === value);
      break;
    case "grade":
      next.grade = without(next.grade, (item) => item === value);
      break;
    case "ram_gb":
      next.ram_gb = without(next.ram_gb, (item) => String(item) === value);
      break;
    case "storage_gb":
      next.storage_gb = without(next.storage_gb, (item) => String(item) === value);
      break;
    case "screen_size":
      next.screen_size_in = without(next.screen_size_in, (item) => String(item) === value);
      break;
    case "portability":
      next.portability = without(next.portability, (item) => item === value);
      if (!next.portability) {
        delete next.weight_max_kg;
        delete next.weight_min_kg;
      }
      break;
    case "budget_band":
      next.budget_band = without(next.budget_band, (item) => item === value);
      break;
    case "battery_health_band":
      next.battery_health_band = without(next.battery_health_band, (item) => item === value);
      break;
    case "max_price":
      delete next.max_price_paise;
      break;
    case "min_price":
      delete next.min_price_paise;
      break;
    case "ram_min":
      delete next.ram_min_gb;
      break;
    case "storage_min":
      delete next.storage_min_gb;
      break;
    case "gpu_model":
      delete next.gpu_model_contains;
      delete next.gpu_type;
      break;
    case "gpu_type":
      delete next.gpu_type;
      break;
    case "battery_min":
      delete next.battery_min_pct;
      break;
    case "battery_max":
      delete next.battery_max_pct;
      break;
    case "warranty_min":
      delete next.warranty_min_months;
      break;
    case "screen":
      delete next.screen_min_in;
      delete next.screen_max_in;
      break;
    case "weight_max":
      delete next.weight_max_kg;
      break;
    case "weight_min":
      delete next.weight_min_kg;
      break;
    default:
      break;
  }
  if (next.use_cases && next.use_cases.length === 0) delete next.use_cases;
  if (next.brands && next.brands.length === 0) delete next.brands;
  if (next.grade && next.grade.length === 0) delete next.grade;
  return next;
}

// ---------------------------------------------------------------------------
// Hard filter matching
// ---------------------------------------------------------------------------

function availableGrades(doc: DocRow, catalogProduct?: CatalogProduct): string[] {
  if (catalogProduct) {
    const variants = catalogProduct.variants.filter(
      (variant) => variant.is_active !== false && (doc.in_stock ? variant.in_stock : true)
    );
    const grades = Array.from(new Set(variants.map((variant) => variant.grade_code)));
    if (grades.length > 0) return grades;
  }
  const map: Record<number, string> = { 1: "A", 2: "B", 3: "C" };
  return [map[doc.min_grade_rank] ?? "A"];
}

export function matchesFilters(
  doc: DocRow,
  filters: SearchQueryFilters,
  catalogProduct?: CatalogProduct
): boolean {
  if (filters.in_stock_only !== false && !doc.in_stock) return false;
  const specs = doc.specs ?? {};
  const tags = (doc.use_case_tags ?? []).map((tag) => String(tag).toLowerCase());

  if (filters.brands?.length) {
    const wanted = filters.brands.map((brand) => brand.toLowerCase());
    if (!wanted.includes(String(doc.brand).toLowerCase())) return false;
  }
  if (filters.use_cases?.length) {
    if (!filters.use_cases.some((tag) => tags.includes(String(tag).toLowerCase()))) return false;
  }
  if (filters.max_price_paise !== undefined && doc.min_price_paise > filters.max_price_paise) return false;
  if (filters.min_price_paise !== undefined && doc.min_price_paise < filters.min_price_paise) return false;
  if (filters.brands && filters.brands.length === 0) return false;

  if (filters.cpu_brand?.length) {
    const wanted = filters.cpu_brand.map((value) => value.toLowerCase());
    if (!wanted.includes(String(specs.cpu_brand ?? "").toLowerCase())) return false;
  }
  if (filters.cpu_family?.length) {
    const family = String(specs.cpu_family ?? "").toLowerCase();
    if (!filters.cpu_family.some((value) => family.includes(String(value).toLowerCase()))) return false;
  }
  if (filters.gpu_type) {
    if (String(specs.gpu_type ?? "").toLowerCase() !== filters.gpu_type) return false;
  }
  if (filters.gpu_model_contains) {
    if (!String(specs.gpu_model ?? "").toLowerCase().includes(filters.gpu_model_contains.toLowerCase())) {
      return false;
    }
  }
  if (filters.storage_type?.length) {
    const wanted = filters.storage_type.map((value) => value.toLowerCase());
    if (!wanted.includes(String(specs.storage_type ?? "").toLowerCase())) return false;
  }
  if (filters.os?.length) {
    const os = String(specs.os ?? "").toLowerCase();
    const ok = filters.os.some((value) => {
      const wanted = String(value).toLowerCase();
      if (wanted === "windows") return os.includes("windows");
      if (wanted === "macos") return os.includes("mac") || os.includes("macos");
      return os === wanted || os.includes(wanted);
    });
    if (!ok) return false;
  }
  if (filters.ram_gb?.length) {
    if (!filters.ram_gb.map(Number).includes(Number(specs.ram_gb))) return false;
  }
  if (filters.storage_gb?.length) {
    if (!filters.storage_gb.map(Number).includes(Number(specs.storage_gb))) return false;
  }
  if (filters.ram_min_gb !== undefined && Number(specs.ram_gb ?? 0) < filters.ram_min_gb) return false;
  if (filters.storage_min_gb !== undefined && Number(specs.storage_gb ?? 0) < filters.storage_min_gb) return false;
  if (filters.battery_min_pct !== undefined && doc.max_battery_health_pct < filters.battery_min_pct) return false;
  if (filters.battery_max_pct !== undefined && doc.max_battery_health_pct > filters.battery_max_pct) return false;
  if (filters.battery_health_band?.length) {
    const battery = doc.max_battery_health_pct;
    const ok = filters.battery_health_band.some((band) => {
      if (band === "90-plus") return battery >= 90;
      if (band === "80-89") return battery >= 80 && battery <= 89;
      if (band === "70-79") return battery >= 70 && battery <= 79;
      if (band === "below-70") return battery < 70;
      return true;
    });
    if (!ok) return false;
  }
  if (filters.warranty_min_months !== undefined && doc.warranty_months < filters.warranty_min_months) return false;
  if (filters.screen_min_in !== undefined && Number(specs.screen_size_in ?? 0) < filters.screen_min_in) return false;
  if (filters.screen_max_in !== undefined && Number(specs.screen_size_in ?? 0) > filters.screen_max_in) return false;
  if (filters.screen_size_in?.length) {
    const screen = Number(specs.screen_size_in ?? 0);
    if (!filters.screen_size_in.some((value) => Math.abs(screen - Number(value)) <= 0.06)) return false;
  }
  if (filters.weight_max_kg !== undefined && Number(specs.weight_kg ?? 0) > filters.weight_max_kg + 0.001) return false;
  if (filters.weight_min_kg !== undefined && Number(specs.weight_kg ?? 0) < filters.weight_min_kg) return false;
  if (filters.portability?.length) {
    const weight = Number(specs.weight_kg ?? 0);
    const ok = filters.portability.some((value) =>
      value === "lightweight" ? weight <= 1.6 : weight > 1.6
    );
    if (!ok) return false;
  }
  if (filters.budget_band?.length) {
    const price = doc.min_price_paise;
    const ok = filters.budget_band.some((value) => {
      const band = SEARCH_BUDGET_BANDS.find((item) => item.value === value);
      if (!band) return true;
      if (band.min !== undefined && price < band.min) return false;
      if (band.max !== undefined && price >= band.max) return false;
      return true;
    });
    if (!ok) return false;
  }
  if (filters.grade?.length) {
    const grades = availableGrades(doc, catalogProduct).map((grade) => grade.toUpperCase());
    if (!filters.grade.some((grade) => grades.includes(String(grade).toUpperCase()))) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Retrieval channels (Postgres keyword, trigram, pgvector)
// ---------------------------------------------------------------------------

function buildTsQuery(groups: string[][]): string {
  const clauses: string[] = [];
  for (const group of groups) {
    const terms = Array.from(
      new Set(
        group
          .map((term) => term.toLowerCase().replace(/[^a-z0-9]/g, ""))
          .filter((term) => term.length > 0)
      )
    );
    if (terms.length === 0) continue;
    clauses.push(`(${terms.map((term) => `${term}:*`).join(" | ")})`);
  }
  return clauses.join(" & ");
}

async function keywordChannel(pg: any, groups: string[][]): Promise<Map<string, number>> {
  const ranks = new Map<string, number>();
  const tsquery = buildTsQuery(groups);
  if (!tsquery) return ranks;
  try {
    const rows = rowsOf(
      await pg.raw(
        `select product_id, ts_rank_cd(tsv, to_tsquery('english', ?)) as rank
         from "search_document"
         where deleted_at is null and tsv @@ to_tsquery('english', ?)
         order by rank desc
         limit 100`,
        [tsquery, tsquery]
      )
    );
    rows.forEach((row: any, index: number) => ranks.set(String(row.product_id), index + 1));
  } catch (error: any) {
    console.warn(`[search] keyword channel failed: ${error?.message}`);
  }
  return ranks;
}

async function trigramChannel(pg: any, tokens: string[]): Promise<Map<string, number>> {
  const ranks = new Map<string, number>();
  const clean = tokens.map((token) => token.toLowerCase()).filter((token) => token.length >= 2);
  if (clean.length === 0) return ranks;
  try {
    const rows = rowsOf(
      await pg.raw(
        `select product_id, sim from (
           select product_id,
             (select avg(greatest(
                word_similarity(tok, title || ' ' || brand || ' ' || model),
                word_similarity(tok, title)
             )) from unnest(?::text[]) as tok) as sim
           from "search_document"
           where deleted_at is null
         ) scored
         where sim >= ?
         order by sim desc
         limit 100`,
        [clean, TRIGRAM_THRESHOLD]
      )
    );
    rows.forEach((row: any, index: number) => ranks.set(String(row.product_id), index + 1));
  } catch (error: any) {
    console.warn(`[search] trigram channel failed: ${error?.message}`);
  }
  return ranks;
}

async function semanticChannel(pg: any, queryText: string): Promise<Map<string, number>> {
  const ranks = new Map<string, number>();
  const vector = await embedQuery(queryText);
  if (!vector) return ranks;
  try {
    const literal = vectorLiteral(vector);
    const rows = rowsOf(
      await pg.raw(
        `select product_id, 1 - (embedding <=> ?::vector) as sim
         from "search_document"
         where deleted_at is null and embedding is not null
         order by embedding <=> ?::vector
         limit 80`,
        [literal, literal]
      )
    );
    let rank = 0;
    for (const row of rows) {
      const sim = Number(row.sim);
      if (!Number.isFinite(sim) || sim < SEMANTIC_THRESHOLD) continue;
      rank += 1;
      ranks.set(String(row.product_id), rank);
    }
  } catch (error: any) {
    console.warn(`[search] semantic channel failed: ${error?.message}`);
  }
  return ranks;
}

// ---------------------------------------------------------------------------
// Facets
// ---------------------------------------------------------------------------

function computeFacets(docs: DocRow[], catalogById: Map<string, CatalogProduct>): SearchFacets {
  const facetMap: Record<string, Map<string, { value: string | number; label: string; count: number }>> = {};
  const add = (facet: string, value: string | number, label: string) => {
    const group = (facetMap[facet] ??= new Map());
    const key = String(value);
    const existing = group.get(key);
    if (existing) existing.count += 1;
    else group.set(key, { value, label, count: 1 });
  };

  for (const doc of docs) {
    const specs = doc.specs ?? {};
    const catalogProduct = catalogById.get(doc.product_id);
    for (const tag of doc.use_case_tags ?? []) {
      add("use_case", tag, titleCase(String(tag)));
    }
    const price = doc.min_price_paise;
    for (const band of SEARCH_BUDGET_BANDS) {
      if (band.min !== undefined && price < band.min) continue;
      if (band.max !== undefined && price >= band.max) continue;
      add("budget", band.value, band.label);
      break;
    }
    const weight = Number(specs.weight_kg ?? 0);
    add("portability", weight <= 1.6 ? "lightweight" : "standard", weight <= 1.6 ? "Lightweight" : "Standard");
    for (const grade of availableGrades(doc, catalogProduct)) {
      add("grade", grade, `Grade ${grade}`);
    }
    add("brand", String(doc.brand), String(doc.brand));
    add("availability", doc.in_stock ? "in_stock" : "out_of_stock", doc.in_stock ? "In stock" : "Out of stock");

    const ram = Number(specs.ram_gb ?? 0);
    if (ram > 0) add("ram_gb", ram, `${ram} GB RAM`);
    const storage = Number(specs.storage_gb ?? 0);
    if (storage > 0) add("storage_gb", storage, storage >= 1024 ? `${storage / 1024} TB` : `${storage} GB`);
    if (specs.storage_type) add("storage_type", String(specs.storage_type), String(specs.storage_type));
    if (specs.cpu_brand) add("cpu_brand", String(specs.cpu_brand), titleCase(String(specs.cpu_brand)));
    if (specs.cpu_family) add("cpu_family", String(specs.cpu_family), String(specs.cpu_family));
    if (specs.gpu_type) add("gpu_type", String(specs.gpu_type), titleCase(String(specs.gpu_type)));
    const screen = Math.round(Number(specs.screen_size_in ?? 0) * 10) / 10;
    if (screen > 0) add("screen_size", screen, `${screen}″`);
    const battery = doc.max_battery_health_pct;
    const batteryBand =
      battery >= 90 ? "90-plus" : battery >= 80 ? "80-89" : battery >= 70 ? "70-79" : "below-70";
    add("battery_health", batteryBand, BATTERY_BAND_LABELS[batteryBand]);
    add("warranty_months", doc.warranty_months, `${doc.warranty_months} months`);
    if (specs.os) add("os", String(specs.os), String(specs.os));
  }

  const order = [
    "use_case",
    "budget",
    "portability",
    "grade",
    "brand",
    "availability",
    "ram_gb",
    "storage_gb",
    "storage_type",
    "cpu_brand",
    "cpu_family",
    "gpu_type",
    "screen_size",
    "battery_health",
    "warranty_months",
    "os",
  ];
  const facets: SearchFacets = {};
  for (const facet of order) {
    const group = facetMap[facet];
    if (!group) continue;
    const values: SearchFacetValue[] = Array.from(group.values())
      .sort((a, b) => b.count - a.count || String(a.label).localeCompare(String(b.label)))
      .slice(0, 24);
    if (values.length > 0) facets[facet] = values;
  }
  return facets;
}

// ---------------------------------------------------------------------------
// Response mapping
// ---------------------------------------------------------------------------

function toSearchProduct(doc: DocRow, catalogProduct: CatalogProduct): SearchProduct | null {
  const active = catalogProduct.variants.filter((variant) => variant.is_active !== false);
  if (active.length === 0) return null;
  const inStock = active.filter((variant) => variant.in_stock);
  const pool = inStock.length > 0 ? inStock : active;
  const variant = [...pool].sort(
    (a, b) => a.price_paise - b.price_paise || b.battery_health_pct - a.battery_health_pct
  )[0];
  const specs = doc.specs ?? {};
  const productSpecs: SearchProductSpecs = {
    cpu_brand: String(specs.cpu_brand ?? ""),
    cpu_family: String(specs.cpu_family ?? ""),
    cpu_model: String(specs.cpu_model ?? ""),
    ram_gb: Number(specs.ram_gb ?? 0),
    ram_type: String(specs.ram_type ?? ""),
    storage_gb: Number(specs.storage_gb ?? 0),
    storage_type: String(specs.storage_type ?? ""),
    gpu_type: String(specs.gpu_type ?? ""),
    gpu_model: String(specs.gpu_model ?? ""),
    vram_gb: specs.vram_gb === null || specs.vram_gb === undefined ? null : Number(specs.vram_gb),
    screen_size_in: Number(specs.screen_size_in ?? 0),
    resolution: String(specs.resolution ?? ""),
    refresh_rate_hz:
      specs.refresh_rate_hz === null || specs.refresh_rate_hz === undefined
        ? null
        : Number(specs.refresh_rate_hz),
    weight_kg: Number(specs.weight_kg ?? 0),
    os: String(specs.os ?? ""),
  };
  return {
    id: catalogProduct.id,
    variant_id: variant.id,
    handle: catalogProduct.handle,
    title: catalogProduct.title,
    brand: catalogProduct.brand,
    model: catalogProduct.model,
    subtitle: catalogProduct.subtitle,
    price_paise: variant.price_paise,
    mrp_paise: variant.mrp_paise,
    grade: variant.grade_code,
    battery_health_pct: variant.battery_health_pct,
    warranty_months: variant.warranty_months,
    in_stock: variant.in_stock,
    thumbnail_url: catalogProduct.thumbnail,
    use_case_tags: Array.isArray(doc.use_case_tags) ? doc.use_case_tags : [],
    badges: catalogProduct.badges ?? [],
    search_summary: doc.search_summary,
    specs: productSpecs,
  };
}

// ---------------------------------------------------------------------------
// Optional Upstash REST cache (search results keyed by index_version)
// ---------------------------------------------------------------------------

async function upstashCommand(command: unknown[]): Promise<any | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(url.replace(/\/+$/, ""), {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    return json?.result ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Suggestions / logging
// ---------------------------------------------------------------------------

export function redactQuery(query: string): string {
  return query
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[redacted]")
    .replace(/(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, "[redacted]")
    .slice(0, 200);
}

async function zeroResultSuggestions(pg: any, q: string): Promise<string[]> {
  const suggestions: string[] = [];
  if (q) {
    try {
      const rows = rowsOf(
        await pg.raw(
          `select title, model, brand,
             greatest(
               similarity(lower(title), ?),
               similarity(lower(model), ?),
               word_similarity(?, lower(title || ' ' || brand || ' ' || model))
             ) as sim
           from "search_document"
           where deleted_at is null and in_stock = true
           order by sim desc
           limit 5`,
          [q, q, q]
        )
      );
      const normalized = normalizeSearchQuery(q);
      for (const row of rows) {
        if (Number(row.sim) < 0.28) continue;
        const suggestion = String(row.model || row.title || "").trim();
        if (!suggestion) continue;
        if (normalizeSearchQuery(suggestion) === normalized) continue;
        if (!suggestions.includes(suggestion)) suggestions.push(suggestion);
      }
    } catch (error: any) {
      console.warn(`[search] suggestion lookup failed: ${error?.message}`);
    }
  }
  for (const popular of POPULAR_SEARCHES) {
    if (suggestions.length >= 5) break;
    if (!suggestions.includes(popular)) suggestions.push(popular);
  }
  return suggestions.slice(0, 5);
}

async function logSearch(
  pg: any,
  input: { query: string; normalized: string; resultCount: number; sessionHash?: string; zeroResult: boolean }
): Promise<void> {
  if (!input.normalized) return;
  try {
    await pg.raw(
      `insert into "search_log" (query_redacted, normalized_query, result_count, session_hash)
       values (?, ?, ?, ?)`,
      [
        redactQuery(input.query),
        input.normalized.slice(0, 300),
        input.resultCount,
        input.sessionHash ?? null,
      ]
    );
  } catch (error: any) {
    console.warn(`[search] could not write search_log: ${error?.message}`);
  }
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

export async function runSearch(
  container: MedusaContainer,
  rawParams: SearchEngineParams
): Promise<SearchResponse> {
  const startedAt = Date.now();
  const pg = getPg(container);

  const q = String(rawParams.q ?? "").trim();
  const sort: SearchSort = (SEARCH_SORTS as readonly string[]).includes(String(rawParams.sort))
    ? (rawParams.sort as SearchSort)
    : "relevance";
  const limit = Math.min(MAX_LIMIT, Math.max(1, Math.round(Number(rawParams.limit) || 20)));
  const offset = Math.min(MAX_OFFSET, Math.max(0, Math.round(Number(rawParams.offset) || 0)));
  const includeFacets = rawParams.facets !== false;

  const [synonymRowsRaw, allDocsRaw, catalog, versionRows] = await Promise.all([
    pg.raw(
      `select term, synonyms from "search_synonym" where is_active = true and deleted_at is null`
    ),
    pg.raw(
      `select product_id, title, brand, model, category_handles, search_summary, use_case_tags,
              specs, min_price_paise, in_stock, max_battery_health_pct, min_grade_rank,
              warranty_months, index_version, updated_at
       from "search_document"
       where deleted_at is null`
    ),
    loadCatalog(container),
    pg.raw(
      `select coalesce(max(index_version), 0)::int as version,
              count(*)::int as docs,
              coalesce(bool_or(embedding is not null), false) as has_embedding
       from "search_document" where deleted_at is null`
    ),
  ]);

  const synonymRows: SearchSynonymRow[] = rowsOf(synonymRowsRaw)
    .filter((row: any) => row.term)
    .map((row: any) => ({
      term: String(row.term),
      synonyms: Array.isArray(row.synonyms) ? row.synonyms.map(String) : [],
    }));
  const allDocs: DocRow[] = rowsOf(allDocsRaw).map((row: any) => ({
    ...row,
    specs: typeof row.specs === "string" ? JSON.parse(row.specs) : row.specs ?? {},
    use_case_tags: Array.isArray(row.use_case_tags) ? row.use_case_tags : [],
    category_handles: Array.isArray(row.category_handles) ? row.category_handles : [],
  }));
  const catalogById = new Map<string, CatalogProduct>(
    catalog.products.map((product) => [product.id, product])
  );
  const versionRow = rowsOf(versionRows)[0] ?? { version: 0, docs: 0, has_embedding: false };
  const indexVersion = `v${Number(versionRow.version) || 0}-${Number(versionRow.docs) || 0}`;

  const parsed = parseSearchQuery(q, synonymRows);
  const filters = mergeExplicitFilters(parsed, rawParams);
  const constraints = describeConstraints(filters);

  // Cache lookup keyed by params + index_version (search_text + explicit filters).
  const cacheKey = `klarone:search:${indexVersion}:${createHash("sha256")
    .update(
      JSON.stringify({
        q: parsed.normalized,
        filters,
        sort,
        limit,
        offset,
        facets: includeFacets,
      })
    )
    .digest("hex")}`;
  if (rawParams.cache !== false && process.env.UPSTASH_REDIS_REST_URL) {
    const cached = await upstashCommand(["GET", cacheKey]);
    if (cached) {
      try {
        const response = JSON.parse(String(cached)) as SearchResponse;
        if (rawParams.log !== false && parsed.normalized) {
          await logSearch(pg, {
            query: q,
            normalized: parsed.normalized,
            resultCount: response.count,
            sessionHash: rawParams.session_hash,
            zeroResult: response.zero_result,
          });
        }
        return { ...response, index_version: indexVersion };
      } catch {
        // fall through to recompute
      }
    }
  }

  const filteredDocs = allDocs.filter((doc) => matchesFilters(doc, filters, catalogById.get(doc.product_id)));

  const hasTextQuery = parsed.free_tokens.length > 0;
  let activeDocs = filteredDocs;
  let channels: ChannelRanks = { keyword: new Map(), trigram: new Map(), semantic: new Map() };

  if (hasTextQuery || q.length > 0) {
    const [keyword, trigram, semantic] = await Promise.all([
      hasTextQuery ? keywordChannel(pg, parsed.keyword_groups) : Promise.resolve(new Map()),
      hasTextQuery ? trigramChannel(pg, parsed.free_tokens) : Promise.resolve(new Map()),
      semanticChannel(pg, parsed.normalized),
    ]);
    channels = { keyword, trigram, semantic };
    if (hasTextQuery) {
      activeDocs = filteredDocs.filter(
        (doc) =>
          channels.keyword.has(doc.product_id) ||
          channels.trigram.has(doc.product_id) ||
          channels.semantic.has(doc.product_id)
      );
    }
  }

  // Price + recency ranges for soft intent boosts.
  const prices = activeDocs.map((doc) => doc.min_price_paise);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 0;
  const createdAts = activeDocs.map((doc) => catalogById.get(doc.product_id)?.created_at ?? "");
  const createdTimes = createdAts.map((value) => Date.parse(value)).filter((value) => Number.isFinite(value));
  const minCreated = createdTimes.length ? Math.min(...createdTimes) : 0;
  const maxCreated = createdTimes.length ? Math.max(...createdTimes) : 0;

  const scoreOf = (doc: DocRow): number => {
    let score = 0;
    const kwRank = channels.keyword.get(doc.product_id);
    const triRank = channels.trigram.get(doc.product_id);
    const semRank = channels.semantic.get(doc.product_id);
    if (kwRank) score += RRF_WEIGHT_KEYWORD / (RRF_K + kwRank);
    if (triRank) score += RRF_WEIGHT_TRIGRAM / (RRF_K + triRank);
    if (semRank) score += RRF_WEIGHT_SEMANTIC / (RRF_K + semRank);

    const haystack = `${doc.title} ${doc.brand} ${doc.model}`.toLowerCase();
    const model = String(doc.model ?? "").toLowerCase();
    if (model) {
      if (parsed.normalized.includes(model)) score += 0.02;
      else {
        const modelTokens = model.split(/[\s-]+/).filter((token) => token.length >= 2);
        if (modelTokens.length > 0 && modelTokens.every((token) => parsed.normalized.includes(token))) {
          score += 0.012;
        }
      }
    }
    if (parsed.free_tokens.length > 0) {
      const hits = parsed.free_tokens.filter((token) => haystack.includes(token)).length;
      score += 0.012 * (hits / parsed.free_tokens.length);
    }
    if (parsed.intents.cheap && maxPrice > minPrice) {
      score += 0.015 * (1 - (doc.min_price_paise - minPrice) / (maxPrice - minPrice));
    }
    if (parsed.intents.light) {
      const weight = Number(doc.specs?.weight_kg ?? 99);
      if (weight <= 1.6) score += 0.02;
      else if (weight <= 1.8) score += 0.008;
    }
    if (parsed.intents.battery) score += 0.015 * (doc.max_battery_health_pct / 100);
    if (parsed.intents.best) {
      score +=
        0.008 *
        (doc.max_battery_health_pct / 100 +
          (4 - Math.min(4, doc.min_grade_rank)) / 3 +
          Math.min(1, doc.warranty_months / 12));
    }
    if (parsed.intents.newest) {
      const created = Date.parse(catalogById.get(doc.product_id)?.created_at ?? "");
      if (Number.isFinite(created) && maxCreated > minCreated) {
        score += 0.008 * ((created - minCreated) / (maxCreated - minCreated));
      }
    }
    // Deterministic quality tie-breakers.
    score += 0.004 * (doc.max_battery_health_pct / 100);
    score += 0.002 * Math.min(1, doc.warranty_months / 12);
    score += 0.002 * ((4 - Math.min(4, doc.min_grade_rank)) / 3);
    return score;
  };

  const scored = activeDocs
    .map((doc) => ({ doc, score: scoreOf(doc) }))
    .filter((entry) => catalogById.has(entry.doc.product_id));

  const sortRows = (rows: { doc: DocRow; score: number }[]) => {
    const createdAt = (doc: DocRow) =>
      Date.parse(catalogById.get(doc.product_id)?.created_at ?? "") || 0;
    return [...rows].sort((a, b) => {
      switch (sort) {
        case "price_asc":
          return a.doc.min_price_paise - b.doc.min_price_paise || b.score - a.score;
        case "price_desc":
          return b.doc.min_price_paise - a.doc.min_price_paise || b.score - a.score;
        case "newest":
          return createdAt(b.doc) - createdAt(a.doc) || b.score - a.score;
        case "battery_desc":
          return b.doc.max_battery_health_pct - a.doc.max_battery_health_pct || b.score - a.score;
        default:
          return (
            b.score - a.score ||
            b.doc.max_battery_health_pct - a.doc.max_battery_health_pct ||
            a.doc.min_grade_rank - b.doc.min_grade_rank ||
            a.doc.min_price_paise - b.doc.min_price_paise
          );
      }
    });
  };

  const sorted = sortRows(scored);
  const count = sorted.length;
  const pageRows = sorted.slice(offset, offset + limit);
  const products = pageRows
    .map((entry) => toSearchProduct(entry.doc, catalogById.get(entry.doc.product_id)!))
    .filter((product): product is SearchProduct => Boolean(product));

  const facets = includeFacets ? computeFacets(activeDocs, catalogById) : {};
  const zeroResult = count === 0;

  let suggestions: string[] = [];
  let relaxations: SearchRelaxation[] | undefined;
  let closestMatches: SearchProduct[] | undefined;

  if (zeroResult) {
    suggestions = await zeroResultSuggestions(pg, parsed.normalized);
    const relaxationCandidates = constraints
      .map((constraint) => {
        const relaxed = dropConstraint(filters, constraint.key);
        const relaxedCount = allDocs.filter((doc) =>
          matchesFilters(doc, relaxed, catalogById.get(doc.product_id))
        ).length;
        return { key: constraint.key, label: constraint.label, count: relaxedCount };
      })
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    relaxations = relaxationCandidates;
    if (relaxationCandidates.length > 0) {
      const best = relaxationCandidates[0];
      const relaxedFilters = dropConstraint(filters, best.key);
      const relaxedDocs = allDocs
        .filter((doc) => matchesFilters(doc, relaxedFilters, catalogById.get(doc.product_id)))
        .map((doc) => ({ doc, score: scoreOf(doc) }))
        .sort((a, b) => a.doc.min_price_paise - b.doc.min_price_paise);
      closestMatches = relaxedDocs
        .slice(0, 4)
        .map((entry) => toSearchProduct(entry.doc, catalogById.get(entry.doc.product_id)!))
        .filter((product): product is SearchProduct => Boolean(product));
    }
  } else {
    suggestions = [];
  }

  const response: SearchResponse = {
    products,
    count,
    limit,
    offset,
    facets,
    suggestions,
    zero_result: zeroResult,
    ...(relaxations && relaxations.length > 0 ? { relaxations } : {}),
    ...(closestMatches && closestMatches.length > 0 ? { closest_matches: closestMatches } : {}),
    index_version: indexVersion,
    normalized_query: parsed.normalized,
    constraints,
    intents: parsed.intents,
  };

  if (rawParams.cache !== false && process.env.UPSTASH_REDIS_REST_URL) {
    await upstashCommand(["SET", cacheKey, JSON.stringify(response), "EX", SEARCH_CACHE_TTL_SECONDS]);
  }
  if (rawParams.log !== false && parsed.normalized) {
    await logSearch(pg, {
      query: q,
      normalized: parsed.normalized,
      resultCount: count,
      sessionHash: rawParams.session_hash,
      zeroResult,
    });
  }
  if (process.env.NODE_ENV !== "test") {
    const elapsed = Date.now() - startedAt;
    if (elapsed > 500) console.warn(`[search] slow query (${elapsed}ms): ${parsed.normalized}`);
  }

  return response;
}

// Keep formatFacetValue referenced for API consumers/tests without changing response shape.
export { formatFacetValue };
