import {
  createInventoryItemsWorkflow,
  createInventoryLevelsWorkflow,
  createProductsWorkflow,
} from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import type {
  CatalogGrade,
  CatalogSpecs,
  TestingChecklistItem,
  UseCase,
} from "@klarone/shared";
import { REFURB_MODULE } from "../modules/refurb";

export interface CatalogWriteVariant {
  sku: string;
  title?: string;
  grade: string;
  battery_health_pct: number;
  warranty_months: number;
  cosmetic_notes: string;
  accessories_included?: string[];
  price_inr: number;
  mrp_inr: number;
  stock_qty: number;
}

export interface CatalogWriteProduct {
  handle: string;
  title: string;
  brand: string;
  model: string;
  subtitle: string;
  description: string;
  search_summary?: string;
  specs: CatalogSpecs;
  ports: string[];
  use_case_tags: UseCase[];
  badges: string[];
  collection_handle?: string | null;
  accessories_included: string[];
  testing_checklist: TestingChecklistItem[];
  hsn_code?: string;
  default_warranty_months?: number;
  image_urls: string[];
  variants: CatalogWriteVariant[];
  metadata?: Record<string, unknown>;
}

export interface CatalogWriteContext {
  container: MedusaContainer;
  salesChannelId: string;
  locationId: string;
  shippingProfileId?: string;
  collectionIds: Record<string, string>;
  grades?: CatalogGrade[];
}

export interface CreatedCatalogProduct {
  product_id: string;
  handle: string;
  variant_ids: string[];
  skus: string[];
}

export async function uploadCatalogImage(
  container: MedusaContainer,
  filename: string,
  png: Buffer
): Promise<{ id: string; url: string }> {
  const fileModule = container.resolve(Modules.FILE);
  const [file] = await fileModule.createFiles([
    {
      filename,
      mimeType: "image/png",
      content: png.toString("base64"),
    },
  ]);
  return { id: file.id, url: file.url };
}

/**
 * Creates Medusa products + variants (with INR prices, inventory items and
 * stock levels) and the matching `refurb_product_profile` /
 * `refurb_variant_profile` rows. Used by the seed script and CSV import.
 */
export async function createCatalogProducts(
  ctx: CatalogWriteContext,
  products: CatalogWriteProduct[]
): Promise<CreatedCatalogProduct[]> {
  if (products.length === 0) return [];
  const { container } = ctx;
  const refurb: any = container.resolve(REFURB_MODULE);

  // 1. Create one inventory item per variant so variants can link to them.
  // Existing SKUs are reused (inventory items may survive a previously failed run).
  const inventoryService: any = container.resolve(Modules.INVENTORY);
  const skus = products.flatMap((product) => product.variants.map((variant) => variant.sku));
  const inventoryItemIdBySku = new Map<string, string>();
  const existingInventoryItems: any[] = await inventoryService.listInventoryItems({ sku: skus });
  for (const item of existingInventoryItems) {
    inventoryItemIdBySku.set(String(item.sku), String(item.id));
  }
  const itemsToCreate = products.flatMap((product) =>
    product.variants
      .filter((variant) => !inventoryItemIdBySku.has(variant.sku))
      .map((variant) => ({
        sku: variant.sku,
        title: `${product.title} — ${variant.title ?? `Grade ${variant.grade}`}`,
      }))
  );
  if (itemsToCreate.length > 0) {
    const { result: inventoryItems } = await createInventoryItemsWorkflow(container).run({
      input: { items: itemsToCreate },
    });
    itemsToCreate.forEach((input, index) => {
      inventoryItemIdBySku.set(input.sku, inventoryItems[index].id);
    });
  }

  // 1b. Product tags must exist before products can reference them.
  const tagValues = Array.from(new Set(products.flatMap((product) => product.use_case_tags)));
  const productService: any = container.resolve(Modules.PRODUCT);
  const existingTags: any[] = await productService.listProductTags({ value: tagValues });
  const tagIdByValue = new Map<string, string>(
    existingTags.map((tag: any) => [String(tag.value), String(tag.id)])
  );
  const missingTagValues = tagValues.filter((value) => !tagIdByValue.has(value));
  if (missingTagValues.length > 0) {
    const createdTags = await productService.createProductTags(
      missingTagValues.map((value) => ({ value }))
    );
    for (const tag of createdTags) tagIdByValue.set(String(tag.value), String(tag.id));
  }

  // 2. Create products + variants via the core workflow.
  const workflowProducts = products.map((product) => {
    const grades = Array.from(new Set(product.variants.map((variant) => variant.grade)));
    const collectionId = product.collection_handle
      ? ctx.collectionIds[product.collection_handle]
      : undefined;
    return {
      title: product.title,
      subtitle: product.subtitle,
      description: product.description,
      handle: product.handle,
      status: "published",
      thumbnail: product.image_urls[0],
      images: product.image_urls.map((url) => ({ url })),
      options: [{ title: "Grade", values: grades }],
      tags: product.use_case_tags.map((value) => ({ id: tagIdByValue.get(value) })),
      metadata: {
        brand: product.brand,
        model: product.model,
        use_case_tags: product.use_case_tags,
        badges: product.badges,
        ...(product.metadata ?? {}),
      },
      sales_channels: [{ id: ctx.salesChannelId }],
      ...(collectionId ? { collection_id: collectionId } : {}),
      ...(ctx.shippingProfileId ? { shipping_profile_id: ctx.shippingProfileId } : {}),
      variants: product.variants.map((variant) => ({
        title:
          variant.title ??
          `Grade ${variant.grade} · ${product.specs.ram_gb} GB / ${product.specs.storage_gb} GB ${product.specs.storage_type}`,
        sku: variant.sku,
        options: { Grade: variant.grade },
        prices: [{ amount: variant.price_inr, currency_code: "inr" }],
        manage_inventory: true,
        inventory_items: [
          {
            inventory_item_id: inventoryItemIdBySku.get(variant.sku),
            required_quantity: 1,
          },
        ],
        metadata: {
          mrp_paise: Math.round(variant.mrp_inr * 100),
          mrp_inr: variant.mrp_inr,
          condition_grade: variant.grade,
          battery_health_pct: variant.battery_health_pct,
        },
      })),
    };
  });

  const { result: createdProducts } = await createProductsWorkflow(container).run({
    input: { products: workflowProducts as any },
  });

  // 3. Stock levels for every variant at the single India stock location.
  const variantIdBySku = new Map<string, string>();
  for (const product of createdProducts as any[]) {
    for (const variant of product.variants ?? []) {
      if (variant?.sku) variantIdBySku.set(variant.sku, variant.id);
    }
  }
  const existingLevels: any[] = await inventoryService.listInventoryLevels({
    inventory_item_id: Array.from(inventoryItemIdBySku.values()),
  });
  const levelExists = new Set(
    existingLevels.map((level) => `${level.inventory_item_id}:${level.location_id}`)
  );
  const inventoryLevels = products
    .flatMap((product) =>
      product.variants.map((variant) => ({
        inventory_item_id: inventoryItemIdBySku.get(variant.sku) as string,
        location_id: ctx.locationId,
        stocked_quantity: variant.stock_qty,
      }))
    )
    .filter((level) => !levelExists.has(`${level.inventory_item_id}:${level.location_id}`));
  if (inventoryLevels.length > 0) {
    await createInventoryLevelsWorkflow(container).run({
      input: { inventory_levels: inventoryLevels },
    });
  }

  // 4. Refurb profile rows.
  const productProfiles = products.map((product, index) => {
    const created = createdProducts[index] as any;
    const specs = product.specs;
    return {
      product_id: created.id as string,
      brand: product.brand,
      model: product.model,
      specs_raw: specs,
      cpu_brand: specs.cpu_brand,
      cpu_family: specs.cpu_family,
      cpu_model: specs.cpu_model,
      ram_gb: specs.ram_gb,
      ram_type: specs.ram_type,
      storage_gb: specs.storage_gb,
      storage_type: specs.storage_type,
      gpu_type: specs.gpu_type,
      gpu_model: specs.gpu_model,
      vram_gb: specs.vram_gb,
      screen_size_in: specs.screen_size_in,
      resolution: specs.resolution,
      refresh_rate_hz: specs.refresh_rate_hz,
      weight_kg: specs.weight_kg,
      os: specs.os,
      ports: product.ports,
      use_case_tags: product.use_case_tags,
      search_summary: product.search_summary ?? product.description.slice(0, 400),
      accessories_included: product.accessories_included,
      testing_checklist: product.testing_checklist,
      hsn_code: product.hsn_code ?? "8471",
      default_warranty_months: product.default_warranty_months ?? 6,
      enrichment_status: "pending",
      enrichment_version: 0,
      enrichment_error: null,
      manual_overrides: null,
    };
  });

  const variantProfiles = products.flatMap((product) =>
    product.variants.map((variant) => ({
      variant_id: variantIdBySku.get(variant.sku) as string,
      condition_grade_code: variant.grade,
      battery_health_pct: variant.battery_health_pct,
      cosmetic_notes: variant.cosmetic_notes,
      warranty_months: variant.warranty_months,
      serial_or_asset_ref: null,
      accessories_included: variant.accessories_included ?? product.accessories_included,
      is_active: true,
    }))
  );

  await refurb.createRefurbProductProfiles(productProfiles);
  await refurb.createRefurbVariantProfiles(variantProfiles);

  return products.map((product, index) => {
    const created = createdProducts[index] as any;
    return {
      product_id: created.id as string,
      handle: product.handle,
      skus: product.variants.map((variant) => variant.sku),
      variant_ids: product.variants.map((variant) => variantIdBySku.get(variant.sku) as string),
    };
  });
}

/** Creates any missing stock location and links it to the sales channel. */
export async function ensureSalesChannelLinkedLocation(
  container: MedusaContainer,
  salesChannelId: string,
  locationId: string
): Promise<void> {
  const { linkSalesChannelsToStockLocationWorkflow } = await import(
    "@medusajs/medusa/core-flows"
  );
  await linkSalesChannelsToStockLocationWorkflow(container).run({
    input: { id: locationId, add: [salesChannelId], remove: [] },
  });
}
