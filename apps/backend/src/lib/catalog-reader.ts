import { ContainerRegistrationKeys, Modules, getVariantAvailability } from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import type {
  CatalogGrade,
  CatalogProduct,
  CatalogResponse,
  CatalogSpecs,
  CatalogVariant,
  TestingChecklistItem,
  UseCase,
} from "@klarone/shared";
import { REFURB_MODULE } from "../modules/refurb";
import type RefurbModuleService from "../modules/refurb/service";

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return fallback;
}

function inrPrice(prices: unknown): number | null {
  if (!Array.isArray(prices)) return null;
  const inr = prices.find(
    (price: any) => String(price?.currency_code ?? "").toLowerCase() === "inr"
  ) as any;
  if (!inr) return null;
  const raw = inr.amount ?? inr.raw_amount?.value ?? inr.raw_amount;
  const amount = toNumber(raw, Number.NaN);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100);
}

function mrpFromMetadata(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== "object") return null;
  const value = (metadata as Record<string, unknown>).mrp_paise;
  const paise = toNumber(value, Number.NaN);
  return Number.isFinite(paise) && paise > 0 ? Math.round(paise) : null;
}

/**
 * Merges Medusa core catalog rows with the `refurb` custom module and live
 * inventory availability into the storefront catalog contract
 * (`packages/shared/src/catalog.ts`). Money is integer paise.
 */
export async function loadCatalog(
  container: MedusaContainer,
  options: { handle?: string } = {}
): Promise<CatalogResponse> {
  const query: any = container.resolve(ContainerRegistrationKeys.QUERY);
  const refurb = container.resolve<RefurbModuleService>(REFURB_MODULE);

  const [gradeRows, productProfiles, variantProfiles, channels] = await Promise.all([
    refurb.listRefurbGrades({}) as Promise<any[]>,
    refurb.listRefurbProductProfiles({}) as Promise<any[]>,
    refurb.listRefurbVariantProfiles({}) as Promise<any[]>,
    container.resolve(Modules.SALES_CHANNEL).listSalesChannels({}),
  ]);

  const grades: CatalogGrade[] = gradeRows
    .filter((grade) => grade.is_active !== false)
    .map((grade) => ({
      code: String(grade.code),
      label: String(grade.label),
      description: String(grade.description),
      battery_health_min_pct: toNumber(grade.battery_health_min_pct),
      warranty_months_default: toNumber(grade.warranty_months_default),
      display_order: toNumber(grade.display_order),
      is_active: grade.is_active !== false,
    }))
    .sort((a, b) => a.display_order - b.display_order);

  const profileByProduct = new Map<string, any>(
    productProfiles.map((profile) => [profile.product_id, profile])
  );
  const profileByVariant = new Map<string, any>(
    variantProfiles.map((profile) => [profile.variant_id, profile])
  );
  const gradeByCode = new Map<string, CatalogGrade>(grades.map((grade) => [grade.code, grade]));
  const productIds = Array.from(profileByProduct.keys());
  if (productIds.length === 0) {
    return { products: [], grades, generated_at: new Date().toISOString() };
  }

  const filters: Record<string, unknown> = {
    id: productIds,
    status: "published",
  };
  if (options.handle) filters.handle = options.handle;

  const { data: products } = await query.graph({
    entity: "product",
    fields: [
      "id",
      "title",
      "subtitle",
      "description",
      "handle",
      "thumbnail",
      "status",
      "created_at",
      "metadata",
      "collection.id",
      "collection.handle",
      "tags.id",
      "tags.value",
      "images.id",
      "images.url",
      "images.rank",
      "variants.id",
      "variants.title",
      "variants.sku",
      "variants.manage_inventory",
      "variants.metadata",
      "variants.prices.amount",
      "variants.prices.currency_code",
    ],
    filters,
  });

  const salesChannelId = channels[0]?.id;
  const variantIds = (products as any[]).flatMap((product) =>
    (product.variants ?? []).map((variant: any) => variant.id)
  );
  let availability: Record<string, { availability: number | null }> = {};
  if (variantIds.length > 0 && salesChannelId) {
    availability = (await getVariantAvailability(query, {
      variant_ids: variantIds,
      sales_channel_id: salesChannelId,
    })) as any;
  }

  const catalogProducts: CatalogProduct[] = [];
  for (const rawProduct of products as any[]) {
    const profile = profileByProduct.get(rawProduct.id);
    if (!profile) continue;

    const images: string[] = [...(rawProduct.images ?? [])]
      .sort((a, b) => toNumber(a.rank) - toNumber(b.rank))
      .map((image: any) => String(image.url))
      .filter(Boolean);
    const thumbnail = rawProduct.thumbnail || images[0] || "";
    const productMrps: number[] = [];

    const variants: CatalogVariant[] = [];
    for (const rawVariant of rawProduct.variants ?? []) {
      const variantProfile = profileByVariant.get(rawVariant.id);
      if (!variantProfile) continue;
      const gradeCode = String(variantProfile.condition_grade_code);
      const grade = gradeByCode.get(gradeCode);
      const pricePaise = inrPrice(rawVariant.prices);
      if (pricePaise === null) continue;
      const mrpPaise = mrpFromMetadata(rawVariant.metadata);
      const stockQty = Math.max(0, toNumber(availability[rawVariant.id]?.availability, 0));
      const isActive = variantProfile.is_active !== false;
      if (isActive) {
        variants.push({
          id: rawVariant.id,
          title: rawVariant.title || `Grade ${gradeCode}`,
          sku: rawVariant.sku ?? "",
          grade_code: gradeCode,
          grade_label: grade?.label ?? `Grade ${gradeCode}`,
          grade_description: grade?.description ?? "",
          battery_health_pct: toNumber(variantProfile.battery_health_pct),
          warranty_months: toNumber(variantProfile.warranty_months),
          cosmetic_notes: variantProfile.cosmetic_notes ?? "",
          accessories_included: Array.isArray(variantProfile.accessories_included)
            ? variantProfile.accessories_included
            : Array.isArray(profile.accessories_included)
              ? profile.accessories_included
              : [],
          price_paise: pricePaise,
          mrp_paise: mrpPaise,
          stock_qty: stockQty,
          in_stock: stockQty > 0,
          is_active: true,
        });
        if (mrpPaise) productMrps.push(mrpPaise);
      }
    }

    if (variants.length === 0) continue;

    const buyable = variants.filter((variant) => variant.in_stock);
    const priceSource = buyable.length > 0 ? buyable : variants;
    const minPricePaise = Math.min(...priceSource.map((variant) => variant.price_paise));
    const mrpCandidates = priceSource
      .map((variant) => variant.mrp_paise)
      .filter((value): value is number => value !== null && value > minPricePaise);
    const mrpPaise =
      mrpCandidates.length > 0
        ? Math.min(...mrpCandidates)
        : productMrps.length > 0
          ? Math.min(...productMrps)
          : null;

    const specs: CatalogSpecs = {
      cpu_brand: String(profile.cpu_brand),
      cpu_family: String(profile.cpu_family),
      cpu_model: String(profile.cpu_model),
      ram_gb: toNumber(profile.ram_gb),
      ram_type: String(profile.ram_type),
      storage_gb: toNumber(profile.storage_gb),
      storage_type: String(profile.storage_type),
      gpu_type: String(profile.gpu_type),
      gpu_model: String(profile.gpu_model),
      vram_gb:
        profile.vram_gb === null || profile.vram_gb === undefined
          ? null
          : toNumber(profile.vram_gb),
      screen_size_in: toNumber(profile.screen_size_in),
      resolution: String(profile.resolution),
      refresh_rate_hz:
        profile.refresh_rate_hz === null || profile.refresh_rate_hz === undefined
          ? null
          : toNumber(profile.refresh_rate_hz),
      weight_kg: toNumber(profile.weight_kg),
      os: String(profile.os),
    };

    const minimumRank = Math.min(
      ...variants.map((variant) => gradeByCode.get(variant.grade_code)?.display_order ?? 99)
    );

    catalogProducts.push({
      id: rawProduct.id,
      handle: rawProduct.handle,
      title: rawProduct.title,
      brand: String(profile.brand),
      model: String(profile.model),
      subtitle: rawProduct.subtitle ?? "",
      description: rawProduct.description ?? "",
      search_summary: String(profile.search_summary ?? ""),
      thumbnail,
      images,
      use_case_tags: Array.isArray(profile.use_case_tags)
        ? (profile.use_case_tags as UseCase[])
        : [],
      collection_handle: rawProduct.collection?.handle ?? null,
      badges: Array.isArray(rawProduct.metadata?.badges)
        ? (rawProduct.metadata.badges as string[])
        : [],
      specs,
      ports: Array.isArray(profile.ports) ? profile.ports : [],
      accessories_included: Array.isArray(profile.accessories_included)
        ? profile.accessories_included
        : [],
      testing_checklist: Array.isArray(profile.testing_checklist)
        ? (profile.testing_checklist as TestingChecklistItem[])
        : [],
      default_warranty_months: toNumber(profile.default_warranty_months, 6),
      hsn_code: String(profile.hsn_code ?? "8471"),
      variants,
      min_price_paise: minPricePaise,
      mrp_paise: mrpPaise,
      max_battery_health_pct: Math.max(...variants.map((variant) => variant.battery_health_pct)),
      min_grade_rank: Number.isFinite(minimumRank) ? minimumRank : 99,
      in_stock: buyable.length > 0,
      created_at: rawProduct.created_at
        ? new Date(rawProduct.created_at).toISOString()
        : undefined,
    });
  }

  catalogProducts.sort((a, b) => a.title.localeCompare(b.title));

  return {
    products: catalogProducts,
    grades,
    generated_at: new Date().toISOString(),
  };
}
