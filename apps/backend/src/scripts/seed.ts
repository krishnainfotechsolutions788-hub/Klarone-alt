import type { ExecArgs } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createLocationFulfillmentSetWorkflow,
  createRegionsWorkflow,
  createSalesChannelsWorkflow,
  createServiceZonesWorkflow,
  createShippingOptionsWorkflow,
  createStockLocationsWorkflow,
  updateRegionsWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  CATALOG_COLLECTIONS,
  USE_CASES,
  type CatalogGrade,
  type UseCase,
} from "@klarone/shared";
import {
  SEED_GRADES,
  SEED_PRODUCTS,
  STANDARD_TESTING_CHECKLIST,
  buildSeedVariantPlans,
  seedDescription,
  seedSearchSummary,
  type SeedProductInput,
} from "../lib/catalog-seed-data";
import { renderLaptopImagePng } from "../lib/laptop-image";
import {
  createCatalogProducts,
  ensureSalesChannelLinkedLocation,
  uploadCatalogImage,
  type CatalogWriteProduct,
} from "../lib/catalog-writer";
import { REFURB_MODULE } from "../modules/refurb";
import { seedAiDefaults } from "../lib/ai-store";

const REGION_NAME = "India";
const STOCK_LOCATION_NAME = "Klarone Warehouse (India)";
const SALES_CHANNEL_NAME = "Klarone Online Store";
const FULFILLMENT_SET_NAME = "Klarone India Shipping";
const SERVICE_ZONE_NAME = "India";
const SHIPPING_OPTION_NAME = "Standard Delivery";
const SHIPPING_PROVIDER_ID = "manual_manual";
const SYSTEM_PAYMENT_PROVIDER_ID = "pp_system_default";

function primaryUseCase(product: SeedProductInput): UseCase {
  const match = product.use_case_tags.find((tag) => USE_CASES.includes(tag));
  return match ?? "business";
}

function primaryGrade(product: SeedProductInput): string {
  return product.variants[0]?.grade ?? "B";
}

function toWriteProduct(
  product: SeedProductInput,
  imageUrls: string[],
  grades: CatalogGrade[]
): CatalogWriteProduct {
  const gradeDefaults = new Map(grades.map((grade) => [grade.code, grade]));
  const plans = buildSeedVariantPlans(product);
  return {
    handle: product.handle,
    title: product.title,
    brand: product.brand,
    model: product.model,
    subtitle: product.subtitle,
    description: seedDescription(product),
    search_summary: seedSearchSummary(product),
    specs: product.specs,
    ports: product.ports,
    use_case_tags: product.use_case_tags,
    badges: product.badges,
    collection_handle: product.use_case_tags[0] ?? null,
    accessories_included: product.accessories_included ?? ["Charger", "Power cable"],
    testing_checklist:
      product.testing_checklist && product.testing_checklist.length > 0
        ? product.testing_checklist
        : STANDARD_TESTING_CHECKLIST,
    hsn_code: "8471",
    default_warranty_months:
      gradeDefaults.get(primaryGrade(product))?.warranty_months_default ?? 6,
    image_urls: imageUrls,
    variants: plans.map((plan) => ({
      sku: plan.sku,
      title: plan.title,
      grade: plan.grade,
      battery_health_pct: plan.battery_health_pct,
      warranty_months: plan.warranty_months,
      cosmetic_notes: plan.cosmetic_notes,
      accessories_included: plan.accessories_included,
      price_inr: plan.price_inr,
      mrp_inr: plan.mrp_inr,
      stock_qty: plan.stock_qty,
    })),
  };
}

/**
 * Phase 2 local seed: India/INR region, stock location, sales channel link,
 * 3 provisional grades (OD-D08), 7 collections, and 28 refurbished laptop
 * models (30 sellable grade variants) with generated placeholder images
 * uploaded through the active file provider (R2 when configured). Idempotent:
 * existing grades/collections/handles are skipped.
 *
 * Run: pnpm --filter @klarone/backend seed
 */
export default async function seed({ container }: ExecArgs) {
  const productService: any = container.resolve(Modules.PRODUCT);
  const regionService: any = container.resolve(Modules.REGION);
  const stockLocationService: any = container.resolve(Modules.STOCK_LOCATION);
  const salesChannelService: any = container.resolve(Modules.SALES_CHANNEL);
  const storeService: any = container.resolve(Modules.STORE);
  const fulfillmentService: any = container.resolve(Modules.FULFILLMENT);
  const refurb: any = container.resolve(REFURB_MODULE);

  const log = (message: string) => console.log(`[seed] ${message}`);

  // --- Region (India, INR, tax-inclusive pricing) ---
  const regions = await regionService.listRegions({});
  let region = regions.find((item: any) => item.currency_code === "inr");
  if (!region) {
    const { result } = await createRegionsWorkflow(container).run({
      input: {
        regions: [
          {
            name: REGION_NAME,
            currency_code: "inr",
            countries: ["in"],
            automatic_taxes: false,
            is_tax_inclusive: true,
          },
        ],
      },
    });
    region = result[0];
    log(`created region ${region.name} (${region.currency_code})`);
  } else {
    log(`region exists (${region.name})`);
  }

  // --- Stock location ---
  const locations = await stockLocationService.listStockLocations({});
  let location = locations.find((item: any) => item.name === STOCK_LOCATION_NAME);
  if (!location) {
    const { result } = await createStockLocationsWorkflow(container).run({
      input: {
        locations: [
          {
            name: STOCK_LOCATION_NAME,
            address: {
              address_1: "Klarone fulfilment partner",
              city: "Bhiwandi",
              province: "Maharashtra",
              postal_code: "421302",
              country_code: "in",
            },
          },
        ],
      },
    });
    location = result[0];
    log(`created stock location ${location.name}`);
  } else {
    log(`stock location exists (${location.name})`);
  }

  // --- Payment provider (Phase 4): system provider backs the Klarone
  // custom Razorpay/COD checkout. The real Razorpay payment is created and
  // verified server-side against Razorpay Orders API; Medusa's system payment
  // provider lets completeCartWorkflow place the order exactly once. ---
  await updateRegionsWorkflow(container).run({
    input: {
      selector: { id: region.id },
      update: { payment_providers: [SYSTEM_PAYMENT_PROVIDER_ID] },
    },
  });
  log(`region payment provider enabled (${SYSTEM_PAYMENT_PROVIDER_ID})`);

  // --- Fulfillment: fulfillment set linked to the stock location, India
  // service zone, and a flat free standard shipping option. Idempotent. ---
  let fulfillmentSets: any[] = await fulfillmentService.listFulfillmentSets(
    {},
    { relations: ["locations"] }
  );
  let fulfillmentSet = fulfillmentSets.find(
    (item: any) =>
      item.name === FULFILLMENT_SET_NAME ||
      (item.locations ?? []).some((loc: any) => loc.id === location.id)
  );
  if (!fulfillmentSet) {
    await createLocationFulfillmentSetWorkflow(container).run({
      input: {
        location_id: location.id,
        fulfillment_set_data: {
          name: FULFILLMENT_SET_NAME,
          type: "shipping",
        },
      },
    });
    fulfillmentSets = await fulfillmentService.listFulfillmentSets(
      {},
      { relations: ["locations"] }
    );
    fulfillmentSet =
      fulfillmentSets.find((item: any) => item.name === FULFILLMENT_SET_NAME) ??
      fulfillmentSets.find((item: any) =>
        (item.locations ?? []).some((loc: any) => loc.id === location.id)
      );
    log(`created fulfillment set ${fulfillmentSet?.id ?? "(unknown)"}`);
  } else {
    log(`fulfillment set exists (${fulfillmentSet.id})`);
  }

  let zones: any[] = await fulfillmentService.listServiceZones({
    fulfillment_set_id: fulfillmentSet.id,
  });
  let zone = zones.find((item: any) => item.name === SERVICE_ZONE_NAME) ?? zones[0];
  if (!zone) {
    const { result } = await createServiceZonesWorkflow(container).run({
      input: {
        data: [
          {
            name: SERVICE_ZONE_NAME,
            fulfillment_set_id: fulfillmentSet.id,
            geo_zones: [{ type: "country", country_code: "in" }],
          },
        ],
      },
    });
    zone = result[0];
    log(`created service zone ${zone.id}`);
  } else {
    log(`service zone exists (${zone.id})`);
  }

  const shippingProfiles: any[] = await fulfillmentService.listShippingProfiles({});
  const defaultShippingProfile = shippingProfiles.find(
    (profile) => profile.type === "default"
  );
  if (!defaultShippingProfile) {
    throw new Error("Default shipping profile missing; cannot seed shipping option");
  }
  // Link the manual fulfillment provider to the stock location so shipping
  // options can reference it (`location_fulfillment_provider` link table).
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const { data: locationLinks } = await query.graph({
    entity: "stock_location",
    fields: ["id", "fulfillment_providers.id"],
    filters: { id: location.id },
  });
  const providerLinked = (locationLinks?.[0]?.fulfillment_providers ?? []).some(
    (provider: any) => provider.id === SHIPPING_PROVIDER_ID
  );
  if (!providerLinked) {
    const remoteLink = container.resolve(ContainerRegistrationKeys.LINK);
    await remoteLink.create({
      [Modules.STOCK_LOCATION]: { stock_location_id: location.id },
      [Modules.FULFILLMENT]: { fulfillment_provider_id: SHIPPING_PROVIDER_ID },
    });
    log(`linked fulfillment provider ${SHIPPING_PROVIDER_ID} to stock location`);
  }

  let shippingOptions: any[] = await fulfillmentService.listShippingOptions({
    service_zone_id: zone.id,
  });
  let shippingOption = shippingOptions.find(
    (option: any) => option.name === SHIPPING_OPTION_NAME
  );
  if (!shippingOption) {
    const { result } = await createShippingOptionsWorkflow(container).run({
      input: [
        {
          name: SHIPPING_OPTION_NAME,
          service_zone_id: zone.id,
          shipping_profile_id: defaultShippingProfile.id,
          provider_id: SHIPPING_PROVIDER_ID,
          type: {
            label: SHIPPING_OPTION_NAME,
            description: "Free standard delivery across India",
            code: "standard",
          },
          price_type: "flat",
          prices: [{ amount: 0, currency_code: "inr" }],
        },
      ],
    });
    shippingOption = result[0];
    log(`created shipping option ${shippingOption.name} (${shippingOption.id})`);
  } else {
    log(`shipping option exists (${shippingOption.name})`);
  }

  // --- Sales channel ---
  const channels = await salesChannelService.listSalesChannels({});
  let channel = channels.find((item: any) => item.name === SALES_CHANNEL_NAME) ?? channels[0];
  if (!channel) {
    const { result } = await createSalesChannelsWorkflow(container).run({
      input: { salesChannelsData: [{ name: SALES_CHANNEL_NAME }] },
    });
    channel = result[0];
    log(`created sales channel ${channel.name}`);
  }
  await ensureSalesChannelLinkedLocation(container, channel.id, location.id);

  // --- Store defaults ---
  const stores = await storeService.listStores({});
  const store = stores[0];
  if (store) {
    const updated = await storeService.updateStores(store.id, {
      name: "Klarone",
      default_region_id: region.id,
      default_location_id: location.id,
      default_sales_channel_id: channel.id,
    });
    log(
      `store defaults set (store=${updated?.name}, region=${region.id}, location=${location.id}, channel=${channel.id})`
    );
  }

  // --- Grades ---
  const existingGrades: any[] = await refurb.listRefurbGrades({});
  const existingGradeCodes = new Set(existingGrades.map((grade) => grade.code));
  const missingGrades = SEED_GRADES.filter((grade) => !existingGradeCodes.has(grade.code));
  if (missingGrades.length > 0) {
    await refurb.createRefurbGrades(missingGrades);
    log(`created ${missingGrades.length} grade definitions (provisional, OD-D08)`);
  } else {
    log("grade definitions exist");
  }
  const grades: CatalogGrade[] = [...existingGrades, ...missingGrades].map((grade: any) => ({
    code: grade.code,
    label: grade.label,
    description: grade.description,
    battery_health_min_pct: grade.battery_health_min_pct,
    warranty_months_default: grade.warranty_months_default,
    display_order: grade.display_order,
    is_active: grade.is_active,
  }));

  // --- Collections ---
  const existingCollections: any[] = await productService.listProductCollections({});
  const collectionIds: Record<string, string> = {};
  for (const collection of existingCollections) {
    collectionIds[collection.handle] = collection.id;
  }
  const newCollections = CATALOG_COLLECTIONS.filter(
    (collection) => !collectionIds[collection.handle]
  ).map((collection) => ({
    title: collection.title,
    handle: collection.handle,
    metadata: {
      tagline: collection.tagline,
      description: collection.description,
      rule: collection.useCase
        ? { type: "use_case", use_case: collection.useCase }
        : { type: "max_price_paise", max_price_paise: collection.maxPricePaise },
    },
  }));
  if (newCollections.length > 0) {
    const created = await productService.createProductCollections(newCollections);
    for (const collection of created) collectionIds[collection.handle] = collection.id;
    log(`created ${created.length} collections`);
  } else {
    log("collections exist");
  }

  // --- Products ---
  const handles = SEED_PRODUCTS.map((product) => product.handle);
  const existingProducts: any[] = await productService.listProducts({ handle: handles });
  const existingHandles = new Set(existingProducts.map((product) => product.handle));
  const pending = SEED_PRODUCTS.filter((product) => !existingHandles.has(product.handle));

  if (pending.length === 0) {
    log("all seed products already exist");
  } else {
    const shippingProfiles: any[] = await fulfillmentService.listShippingProfiles({});
    const shippingProfileId = shippingProfiles.find(
      (profile) => profile.type === "default"
    )?.id;

    const writeProducts: CatalogWriteProduct[] = [];
    for (const product of pending) {
      const useCase = primaryUseCase(product);
      const grade = primaryGrade(product);
      const openPng = renderLaptopImagePng({
        brand: product.brand,
        model: product.model,
        useCase,
        grade,
        seed: `${product.handle}-open`,
        variant: "open",
      });
      const lidPng = renderLaptopImagePng({
        brand: product.brand,
        model: product.model,
        useCase,
        grade,
        seed: `${product.handle}-lid`,
        variant: "lid",
      });
      const [openFile, lidFile] = await Promise.all([
        uploadCatalogImage(container, `${product.handle}-open.png`, openPng),
        uploadCatalogImage(container, `${product.handle}-lid.png`, lidPng),
      ]);
      writeProducts.push(toWriteProduct(product, [openFile.url, lidFile.url], grades));
      log(`uploaded images for ${product.handle}`);
    }

    const created = await createCatalogProducts(
      {
        container,
        salesChannelId: channel.id,
        locationId: location.id,
        shippingProfileId,
        collectionIds,
        grades,
      },
      writeProducts
    );
    log(
      `created ${created.length} products with ${created.reduce(
        (sum, item) => sum + item.skus.length,
        0
      )} variants`
    );
  }

  // --- AI prompt v1 + runtime config (Phase 5; requires ai migration applied) ---
  try {
    const aiSeed = await seedAiDefaults(container);
    log(`ai prompt seeded=${aiSeed.prompt_seeded} config_keys=${aiSeed.config_keys}`);
  } catch (error: any) {
    log(`ai seed skipped: ${error?.message ?? error}`);
  }

  log("done");
  log(`region=${region.name} currency=inr stock_location=${STOCK_LOCATION_NAME}`);
  log(
    `catalog total target: ${SEED_PRODUCTS.length} models / ${SEED_PRODUCTS.reduce(
      (sum, product) => sum + product.variants.length,
      0
    )} grade variants`
  );
}
