import type { ExecArgs } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import {
  createCatalogProducts,
  ensureSalesChannelLinkedLocation,
  uploadCatalogImage,
  type CatalogWriteContext,
  type CatalogWriteProduct,
} from "../lib/catalog-writer";
import { renderLaptopImagePng } from "../lib/laptop-image";
import {
  formatImportReport,
  parseCatalogImportCsv,
  type CatalogImportRowResult,
} from "@klarone/shared";
import { REFURB_MODULE } from "../modules/refurb";
import { PLATFORM_MODULE } from "../modules/platform";

/**
 * Phase 2 CSV import verification script (FR-042).
 *
 * Validates `data/sample-import-with-errors.csv` (10 rows, 2 intentional
 * errors), persists an `import_job` + `import_row_error` rows via the
 * `platform` module, prints a readable report, and creates the valid products
 * through `createCatalogProducts`. Safe to re-run: existing SKU handles are
 * skipped while the validation report + job are still recorded.
 */
export default async function importCatalog({ container }: ExecArgs) {
  const fs = await import("node:fs/promises");
  const path = await import("node:path");

  const csvPath = path.resolve(process.cwd(), "data/sample-import-with-errors.csv");
  const csvText = await fs.readFile(csvPath, "utf-8");

  const productService: any = container.resolve(Modules.PRODUCT);
  const stockLocationService: any = container.resolve(Modules.STOCK_LOCATION);
  const salesChannelService: any = container.resolve(Modules.SALES_CHANNEL);
  const regionService: any = container.resolve(Modules.REGION);
  const fulfillmentService: any = container.resolve(Modules.FULFILLMENT);
  const refurb: any = container.resolve(REFURB_MODULE);
  const platform: any = container.resolve(PLATFORM_MODULE);

  const [channels, locations, regions, shippingProfiles, grades] = await Promise.all([
    salesChannelService.listSalesChannels({}),
    stockLocationService.listStockLocations({}),
    regionService.listRegions({ currency_code: "inr" }),
    fulfillmentService.listShippingProfiles({}),
    refurb.listRefurbGrades({}),
  ]);
  const channel = channels[0];
  const location = locations[0];
  const region = regions[0];
  const shippingProfileId = shippingProfiles.find((p: any) => p.type === "default")?.id;

  if (!channel || !location || !region) {
    console.error("Required setup missing: run `pnpm --filter @klarone/backend seed` first");
    process.exit(1);
  }

  await ensureSalesChannelLinkedLocation(container, channel.id, location.id);

  const existingCollections: any[] = await productService.listProductCollections({});
  const collectionIds: Record<string, string> = {};
  for (const collection of existingCollections) collectionIds[collection.handle] = collection.id;

  // 1. Validate + report.
  const parseResult = parseCatalogImportCsv(csvText, {
    allowedGrades: grades.map((grade: any) => String(grade.code)),
  });
  const reportLines = formatImportReport(parseResult);

  // 2. Persist the import job and row errors (platform module).
  const [importJob] = await platform.createImportJobs([
    {
      file_object_key: "sample-import-with-errors.csv",
      status: "validating",
      total_rows: parseResult.totalRows,
      valid_rows: parseResult.validRows,
      error_rows: parseResult.errorRows,
      report: { lines: reportLines },
      created_by: "system",
    },
  ]);
  const jobId = importJob.id as string;

  const rowErrors = parseResult.rows
    .filter((row) => !row.valid)
    .flatMap((row) =>
      row.errors.map((error) => ({
        import_job_id: jobId,
        row_number: row.rowNumber,
        sku: row.sku,
        field: error.field,
        message: error.message,
        raw_row: { value: error.value ?? null },
      }))
    );
  if (rowErrors.length > 0) {
    await platform.createImportRowErrors(rowErrors);
  }

  console.log(`\nCSV import job: ${jobId}`);
  console.log(`File: ${csvPath}`);
  for (const line of reportLines) console.log(line);
  console.log(`Persisted ${rowErrors.length} row error(s).\n`);

  // 3. Create valid rows, skipping SKUs that already exist.
  const validRows = parseResult.rows.filter(
    (row): row is CatalogImportRowResult & { data: NonNullable<CatalogImportRowResult["data"]> } =>
      row.valid && row.data !== null
  );
  if (validRows.length === 0) {
    await platform.updateImportJobs({
      id: jobId,
      status: "completed",
      finished_at: new Date(),
    });
    console.log("No valid rows to import.");
    return;
  }

  const handleForRow = (row: CatalogImportRowResult) =>
    row.data!.sku.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

  const handles = validRows.map(handleForRow);
  const existingProducts: any[] = await productService.listProducts({ handle: handles });
  const existingHandles = new Set(existingProducts.map((product) => product.handle));
  const rowsToCreate = validRows.filter((row) => !existingHandles.has(handleForRow(row)));
  const skippedRows = validRows.length - rowsToCreate.length;

  const writeProducts: CatalogWriteProduct[] = [];
  for (const row of rowsToCreate) {
    const data = row.data;
    const handle = handleForRow(row);

    let imageUrls: string[];
    if (data.image_url) {
      imageUrls = [data.image_url];
    } else {
      const primaryUseCase = data.use_case_tags[0] ?? "business";
      const openPng = renderLaptopImagePng({
        brand: data.brand,
        model: data.model,
        useCase: primaryUseCase,
        grade: data.grade,
        seed: `${handle}-open`,
        variant: "open",
      });
      const lidPng = renderLaptopImagePng({
        brand: data.brand,
        model: data.model,
        useCase: primaryUseCase,
        grade: data.grade,
        seed: `${handle}-lid`,
        variant: "lid",
      });
      const [openFile, lidFile] = await Promise.all([
        uploadCatalogImage(container, `${handle}-open.png`, openPng),
        uploadCatalogImage(container, `${handle}-lid.png`, lidPng),
      ]);
      imageUrls = [openFile.url, lidFile.url];
    }

    writeProducts.push({
      handle,
      title: data.title,
      brand: data.brand,
      model: data.model,
      subtitle: data.subtitle,
      description: data.description,
      search_summary: data.search_summary,
      specs: data.specs,
      ports: data.ports,
      use_case_tags: data.use_case_tags,
      badges: data.badges,
      collection_handle: data.use_case_tags[0] ?? null,
      accessories_included: data.accessories_included,
      testing_checklist: data.testing_checklist,
      hsn_code: "8471",
      default_warranty_months: data.warranty_months,
      image_urls: imageUrls,
      variants: [
        {
          sku: data.sku,
          title: `Grade ${data.grade} · ${data.specs.ram_gb} GB / ${data.specs.storage_gb} GB ${data.specs.storage_type}`,
          grade: data.grade,
          battery_health_pct: data.battery_health_pct,
          warranty_months: data.warranty_months,
          cosmetic_notes: data.cosmetic_notes,
          accessories_included: data.accessories_included,
          price_inr: data.price_inr,
          mrp_inr: data.mrp_inr,
          stock_qty: data.stock_qty,
        },
      ],
    });
  }

  const writeContext: CatalogWriteContext = {
    container,
    salesChannelId: channel.id,
    locationId: location.id,
    shippingProfileId,
    collectionIds,
    grades: grades.map((grade: any) => ({
      code: grade.code,
      label: grade.label,
      description: grade.description,
      battery_health_min_pct: grade.battery_health_min_pct,
      warranty_months_default: grade.warranty_months_default,
      display_order: grade.display_order,
      is_active: grade.is_active,
    })),
  };

  if (writeProducts.length > 0) {
    const created = await createCatalogProducts(writeContext, writeProducts);
    console.log(
      `Created ${created.length} product(s): ${created.map((product) => product.handle).join(", ")}`
    );
  }
  if (skippedRows > 0) {
    console.log(`Skipped ${skippedRows} valid row(s) whose handle already exists.`);
  }

  await platform.updateImportJobs({
    id: jobId,
    status: parseResult.errorRows > 0 ? "completed_with_errors" : "completed",
    finished_at: new Date(),
  });
  console.log(
    `\nImport job ${jobId} finished: ${parseResult.validRows} valid (${writeProducts.length} created, ${skippedRows} skipped), ${parseResult.errorRows} error row(s).`
  );
}
