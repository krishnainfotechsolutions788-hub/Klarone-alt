import type { MedusaContainer } from "@medusajs/framework/types";
import type { CatalogProduct, CatalogSpecs } from "@klarone/shared";
import { loadCatalog } from "./catalog-reader";
import { EMBEDDING_DIMENSION, embedText, embeddingModel, vectorLiteral } from "./embeddings";
import { getPg, rowsOf } from "./pg";
import { REFURB_MODULE } from "../modules/refurb";

export interface EnrichmentReport {
  total: number;
  indexed: number;
  embedded: number;
  failed: number;
  items: { product_id: string; handle?: string; status: "ready" | "failed"; embedding: boolean; error?: string }[];
}

interface ManualOverrides {
  use_case_tags?: string[];
  search_summary?: string;
  specs?: Partial<CatalogSpecs>;
}

const DERIVED_TAG_TAXONOMY = ["gaming", "student", "business", "creator", "lightweight", "coding"] as const;

/** Deterministic spec normalization (`SEARCH_SPEC.md` §9 step 2). */
export function normalizeSearchSpecs(
  specs: CatalogSpecs,
  ports: string[],
  overrides?: Partial<CatalogSpecs>
): CatalogSpecs & { ports: string[] } {
  const merged: CatalogSpecs = { ...specs, ...(overrides ?? {}) };
  return {
    cpu_brand: String(merged.cpu_brand || "other").trim().toLowerCase(),
    cpu_family: String(merged.cpu_family || "").trim(),
    cpu_model: String(merged.cpu_model || "").trim(),
    ram_gb: Math.max(0, Math.round(Number(merged.ram_gb) || 0)),
    ram_type: String(merged.ram_type || "").trim().toUpperCase(),
    storage_gb: Math.max(0, Math.round(Number(merged.storage_gb) || 0)),
    storage_type:
      String(merged.storage_type || "SSD").trim().toUpperCase() === "EMMC"
        ? "eMMC"
        : String(merged.storage_type || "SSD").trim().toUpperCase(),
    gpu_type: String(merged.gpu_type || "integrated").trim().toLowerCase(),
    gpu_model: String(merged.gpu_model || "").trim(),
    vram_gb:
      merged.vram_gb === null || merged.vram_gb === undefined
        ? null
        : Math.max(0, Math.round(Number(merged.vram_gb) || 0)),
    screen_size_in: Math.round((Number(merged.screen_size_in) || 0) * 10) / 10,
    resolution: String(merged.resolution || "").trim().toLowerCase().replace(/\s*x\s*/g, "x"),
    refresh_rate_hz:
      merged.refresh_rate_hz === null || merged.refresh_rate_hz === undefined
        ? null
        : Math.round(Number(merged.refresh_rate_hz) || 0),
    weight_kg: Math.round((Number(merged.weight_kg) || 0) * 100) / 100,
    os: String(merged.os || "").trim(),
    ports: Array.from(new Set((ports ?? []).map((port) => String(port).trim()).filter(Boolean))),
  } as CatalogSpecs & { ports: string[] };
}

/** Deterministic use-case tag derivation (`SEARCH_SPEC.md` §9 step 3). */
export function deriveUseCaseTags(
  specs: CatalogSpecs,
  existing: string[] = [],
  overrides?: string[]
): string[] {
  if (overrides && overrides.length > 0) {
    return Array.from(new Set(overrides.map((tag) => String(tag).toLowerCase())));
  }
  const tags = new Set<string>(existing.map((tag) => String(tag).toLowerCase()));
  if (specs.gpu_type === "dedicated") {
    tags.add("gaming");
    tags.add("creator");
  }
  if (specs.weight_kg > 0 && specs.weight_kg <= 1.6) tags.add("lightweight");
  if (specs.ram_gb >= 16) {
    tags.add("coding");
    if (specs.storage_gb >= 512) tags.add("creator");
  }
  const allowed = new Set<string>(DERIVED_TAG_TAXONOMY);
  return Array.from(tags).filter((tag) => allowed.has(tag));
}

/** Template-first plain-language summary (`SEARCH_SPEC.md` §9 step 4, OD-S05). */
export function buildSearchSummary(
  product: Pick<CatalogProduct, "brand" | "model" | "title">,
  specs: CatalogSpecs,
  tags: string[]
): string {
  const use = tags.length > 0 ? tags.slice(0, 3).join(", ") : "everyday use";
  const gpu =
    specs.gpu_type === "dedicated" && specs.gpu_model
      ? `${specs.gpu_model} graphics`
      : "integrated graphics";
  const text = `${product.brand} ${product.model} refurbished laptop for ${use}: ${specs.cpu_family} ${specs.cpu_model}, ${specs.ram_gb} GB RAM, ${specs.storage_gb} GB ${specs.storage_type}, ${gpu}, ${specs.screen_size_in} inch, ${specs.weight_kg} kg.`;
  return text.length > 240 ? `${text.slice(0, 237)}...` : text;
}

export function buildEmbeddingText(input: {
  title: string;
  brand: string;
  model: string;
  tags: string[];
  summary: string;
  specs: CatalogSpecs & { ports?: string[] };
}): string {
  const { title, brand, model, tags, summary, specs } = input;
  const specBits = [
    `${specs.cpu_family} ${specs.cpu_model}`.trim(),
    `${specs.ram_gb} GB RAM ${specs.ram_type}`.trim(),
    `${specs.storage_gb} GB ${specs.storage_type}`,
    specs.gpu_type === "dedicated" ? `${specs.gpu_model} dedicated graphics` : "integrated graphics",
    `${specs.screen_size_in} inch ${specs.resolution}`,
    `${specs.weight_kg} kg`,
    specs.os,
    (specs.ports ?? []).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  return `${title} ${brand} ${model} ${tags.join(" ")} ${summary} ${specBits}`.trim();
}

function manualOverridesOf(profile: any): ManualOverrides {
  const raw = profile?.manual_overrides;
  if (!raw || typeof raw !== "object") return {};
  return raw as ManualOverrides;
}

async function setStatus(
  refurb: any,
  productId: string,
  status: "pending" | "processing" | "ready" | "failed" | "needs_review",
  error: string | null,
  bumpVersion = false
) {
  try {
    const existing = await refurb.listRefurbProductProfiles({ product_id: productId });
    if (!existing || existing.length === 0) return;
    const update: Record<string, unknown> = {
      enrichment_status: status,
      enrichment_error: error,
    };
    if (bumpVersion) {
      update.enrichment_version = Number(existing[0].enrichment_version ?? 0) + 1;
    }
    await refurb.updateRefurbProductProfiles({ product_id: productId }, update);
  } catch (err: any) {
    console.warn(`[search] could not update enrichment status for ${productId}: ${err?.message}`);
  }
}

async function indexOne(
  container: MedusaContainer,
  catalogProduct: CatalogProduct,
  profile: any,
  existingDoc: any | null,
  options: { force?: boolean; reembed?: boolean } = {}
): Promise<{ embedding: boolean; error?: string }> {
  const pg = getPg(container);
  const overrides = manualOverridesOf(profile);
  const normalized = normalizeSearchSpecs(
    catalogProduct.specs,
    catalogProduct.ports,
    overrides.specs
  );
  const ports = (normalized as any).ports as string[];
  const specs: CatalogSpecs = { ...normalized };
  delete (specs as any).ports;

  const tags = deriveUseCaseTags(specs, catalogProduct.use_case_tags, overrides.use_case_tags);
  const summary =
    overrides.search_summary && overrides.search_summary.trim().length > 0
      ? overrides.search_summary.trim()
      : catalogProduct.search_summary && !options.force
        ? catalogProduct.search_summary
        : buildSearchSummary(catalogProduct, specs, tags);

  const embeddingText = buildEmbeddingText({
    title: catalogProduct.title,
    brand: catalogProduct.brand,
    model: catalogProduct.model,
    tags,
    summary,
    specs: { ...specs, ports },
  });

  const textFingerprint = JSON.stringify({
    title: catalogProduct.title,
    brand: catalogProduct.brand,
    model: catalogProduct.model,
    tags,
    summary,
    specs,
    ports,
  });
  const previousFingerprint =
    existingDoc && existingDoc.text_fingerprint ? String(existingDoc.text_fingerprint) : null;
  const textChanged = options.force || previousFingerprint !== textFingerprint;

  let embedding: number[] | null = null;
  if ((textChanged || options.reembed || !existingDoc?.embedding_model) && embeddingText) {
    embedding = await embedText(embeddingText, "RETRIEVAL_DOCUMENT");
  }

  const buyable = catalogProduct.variants.filter((variant) => variant.in_stock);
  const inStock = buyable.length > 0;
  const variantSource = inStock ? buyable : catalogProduct.variants;
  const minPricePaise = variantSource.length
    ? Math.min(...variantSource.map((variant) => variant.price_paise))
    : catalogProduct.min_price_paise;
  const maxBattery = variantSource.length
    ? Math.max(...variantSource.map((variant) => variant.battery_health_pct))
    : catalogProduct.max_battery_health_pct;
  const maxWarranty = variantSource.length
    ? Math.max(...variantSource.map((variant) => variant.warranty_months))
    : 0;
  const minGradeRank = catalogProduct.min_grade_rank ?? 99;
  const categoryHandles = catalogProduct.collection_handle
    ? [catalogProduct.collection_handle]
    : [];

  const vector = embedding && embedding.length === EMBEDDING_DIMENSION ? vectorLiteral(embedding) : null;
  const sql = `
    insert into "search_document" (
      product_id, title, brand, model, category_handles, search_summary, use_case_tags,
      specs, min_price_paise, in_stock, max_battery_health_pct, min_grade_rank,
      warranty_months, embedding, embedding_model, index_version, text_fingerprint,
      created_at, updated_at, deleted_at
    ) values (
      ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?, ?, ${vector ? "?::vector" : "null"}, ?, 1, ?, now(), now(), null
    )
    on conflict (product_id) do update set
      title = excluded.title,
      brand = excluded.brand,
      model = excluded.model,
      category_handles = excluded.category_handles,
      search_summary = excluded.search_summary,
      use_case_tags = excluded.use_case_tags,
      specs = excluded.specs,
      min_price_paise = excluded.min_price_paise,
      in_stock = excluded.in_stock,
      max_battery_health_pct = excluded.max_battery_health_pct,
      min_grade_rank = excluded.min_grade_rank,
      warranty_months = excluded.warranty_months,
      embedding = coalesce(excluded.embedding, search_document.embedding),
      embedding_model = coalesce(excluded.embedding_model, search_document.embedding_model),
      text_fingerprint = excluded.text_fingerprint,
      index_version = search_document.index_version + 1,
      updated_at = now(),
      deleted_at = null
  `;

  const bindings: any[] = [
    catalogProduct.id,
    catalogProduct.title,
    catalogProduct.brand,
    catalogProduct.model,
    categoryHandles,
    summary,
    tags,
    JSON.stringify({ ...specs, ports }),
    Math.round(minPricePaise),
    inStock,
    Math.round(maxBattery),
    Math.round(minGradeRank),
    Math.round(maxWarranty),
  ];
  if (vector) bindings.push(vector);
  bindings.push(embedding ? embeddingModel() : null, textFingerprint);

  await pg.raw(sql, bindings);

  return { embedding: Boolean(embedding) };
}

/**
 * Rebuilds `search_document` rows for all in-catalog products. Used by the
 * backfill script, admin reindex, and fallback scheduled stale check.
 */
export async function enrichAllProducts(
  container: MedusaContainer,
  options: { force?: boolean; reembed?: boolean } = {}
): Promise<EnrichmentReport> {
  const refurb = container.resolve(REFURB_MODULE) as any;
  const pg = getPg(container);
  const [catalog, profilesResult] = await Promise.all([
    loadCatalog(container),
    pg.raw(`select product_id, enrichment_status, manual_overrides from "refurb_product_profile" where deleted_at is null`),
  ]);
  const profiles = new Map<string, any>(
    rowsOf(profilesResult).map((row: any) => [String(row.product_id), row])
  );

  // Existing docs with text fingerprint + embedding presence.
  const existingRows = rowsOf(
    await pg.raw(
      `select product_id, text_fingerprint, embedding_model, (embedding is not null) as has_embedding from "search_document" where deleted_at is null`
    )
  );
  const existingByProduct = new Map<string, any>(
    existingRows.map((row: any) => [String(row.product_id), row])
  );

  const report: EnrichmentReport = {
    total: catalog.products.length,
    indexed: 0,
    embedded: 0,
    failed: 0,
    items: [],
  };

  for (const product of catalog.products) {
    await setStatus(refurb, product.id, "processing", null);
    try {
      const result = await indexOne(
        container,
        product,
        profiles.get(product.id),
        existingByProduct.get(product.id) ?? null,
        options
      );
      if (result.embedding) report.embedded += 1;
      await setStatus(refurb, product.id, "ready", null, true);
      report.indexed += 1;
      report.items.push({
        product_id: product.id,
        handle: product.handle,
        status: "ready",
        embedding: result.embedding,
      });
    } catch (error: any) {
      const message = String(error?.message ?? error).slice(0, 500);
      console.error(`[search] enrichment failed for ${product.handle}: ${message}`);
      await setStatus(refurb, product.id, "failed", message, true);
      report.failed += 1;
      report.items.push({
        product_id: product.id,
        handle: product.handle,
        status: "failed",
        embedding: false,
        error: message,
      });
    }
  }

  return report;
}

/** Rebuilds one product's search document (subscriber + admin re-enrich). */
export async function enrichProductById(
  container: MedusaContainer,
  productId: string,
  options: { force?: boolean; reembed?: boolean } = {}
): Promise<{ indexed: boolean; embedding: boolean; error?: string; handle?: string }> {
  const refurb = container.resolve(REFURB_MODULE) as any;
  const pg = getPg(container);
  const catalog = await loadCatalog(container);
  const product = catalog.products.find((item) => item.id === productId);
  if (!product) {
    // Product may be unpublished or deleted; keep search index consistent.
    await pg.raw(`update "search_document" set deleted_at = now(), updated_at = now(), index_version = index_version + 1 where product_id = ? and deleted_at is null`, [productId]);
    return { indexed: false, embedding: false, error: "Product not found in catalog" };
  }
  const profiles = rowsOf(
    await pg.raw(`select product_id, manual_overrides from "refurb_product_profile" where product_id = ? and deleted_at is null`, [productId])
  );
  const existing = rowsOf(
    await pg.raw(`select product_id, text_fingerprint, embedding_model from "search_document" where product_id = ?`, [productId])
  );
  await setStatus(refurb, productId, "processing", null);
  try {
    const result = await indexOne(container, product, profiles[0], existing[0] ?? null, options);
    await setStatus(refurb, productId, "ready", null, true);
    return { indexed: true, embedding: result.embedding, handle: product.handle };
  } catch (error: any) {
    const message = String(error?.message ?? error).slice(0, 500);
    await setStatus(refurb, productId, "failed", message, true);
    return { indexed: false, embedding: false, error: message, handle: product.handle };
  }
}

/** Indexes only products whose profile is pending/failed or whose doc is missing. */
export async function enrichStaleProducts(container: MedusaContainer): Promise<EnrichmentReport> {
  const pg = getPg(container);
  const result = await pg.raw(`
    select p.product_id
    from "refurb_product_profile" p
    left join "search_document" d on d.product_id = p.product_id and d.deleted_at is null
    where p.deleted_at is null
      and (
        p.enrichment_status in ('pending', 'failed', 'processing')
        or d.product_id is null
        or d.embedding_model is null
      )
  `);
  const staleIds = new Set(rowsOf(result).map((row: any) => String(row.product_id)));
  const report: EnrichmentReport = { total: 0, indexed: 0, embedded: 0, failed: 0, items: [] };
  for (const productId of staleIds) {
    report.total += 1;
    const outcome = await enrichProductById(container, productId);
    if (outcome.indexed) report.indexed += 1;
    else report.failed += 1;
    if (outcome.embedding) report.embedded += 1;
    report.items.push({
      product_id: productId,
      handle: outcome.handle,
      status: outcome.indexed ? "ready" : "failed",
      embedding: outcome.embedding,
      error: outcome.error,
    });
  }
  return report;
}
