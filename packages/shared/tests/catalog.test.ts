import { describe, expect, it } from "vitest";
import {
  CATALOG_IMPORT_COLUMNS,
  discountPercent,
  filterCatalog,
  formatImportReport,
  formatInr,
  parseCatalogFilters,
  parseCatalogImportCsv,
  type CatalogProduct,
  type CatalogVariant,
} from "../src/index.js";

function csvRow(overrides: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    sku: "KL-TEST-001",
    title: "Dell Latitude 5430 i5",
    brand: "Dell",
    model: "Latitude 5430",
    subtitle: "Intel Core i5 · 16 GB RAM · 512 GB SSD",
    description: "A tested business laptop.",
    cpu_brand: "intel",
    cpu_family: "Core i5",
    cpu_model: "i5-1245U",
    ram_gb: "16",
    ram_type: "DDR4",
    storage_gb: "512",
    storage_type: "SSD",
    gpu_type: "integrated",
    gpu_model: "Intel Iris Xe",
    vram_gb: "",
    screen_size_in: "14",
    resolution: "1920x1080",
    refresh_rate_hz: "60",
    weight_kg: "1.45",
    os: "Windows 11 Pro",
    ports: "USB-C|USB-A|HDMI",
    use_case_tags: "business|student",
    grade: "A",
    battery_health_pct: "92",
    warranty_months: "6",
    cosmetic_notes: "Faint signs of use.",
    accessories_included: "Charger|Power cable",
    testing_checklist: "Power-on:Pass|Display:Pass",
    mrp_inr: "62000",
    price_inr: "38900",
    stock_qty: "4",
    badges: "bestseller",
    image_url: "",
    search_summary: "",
    ...overrides,
  };
  return CATALOG_IMPORT_COLUMNS.map((column) => base[column] ?? "").join(",");
}

function csvFile(rows: Record<string, string>[]): string {
  return [CATALOG_IMPORT_COLUMNS.join(","), ...rows.map((row) => csvRow(row))].join("\n");
}

function variant(overrides: Partial<CatalogVariant> = {}): CatalogVariant {
  return {
    id: "var_1",
    title: "Grade A",
    sku: "KL-1-A",
    grade_code: "A",
    grade_label: "Grade A — Excellent",
    grade_description: "Excellent condition",
    battery_health_pct: 92,
    warranty_months: 6,
    cosmetic_notes: "",
    accessories_included: ["Charger"],
    price_paise: 3_500_000,
    mrp_paise: 7_000_000,
    stock_qty: 3,
    in_stock: true,
    is_active: true,
    ...overrides,
  };
}

function product(overrides: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "prod_1",
    handle: "dell-latitude-5420",
    title: "Dell Latitude 5420",
    brand: "Dell",
    model: "Latitude 5420",
    subtitle: "",
    description: "",
    search_summary: "",
    thumbnail: "https://example.test/a.png",
    images: ["https://example.test/a.png"],
    use_case_tags: ["business"],
    collection_handle: "business",
    badges: ["bestseller"],
    specs: {
      cpu_brand: "intel",
      cpu_family: "Core i5",
      cpu_model: "i5-1145G7",
      ram_gb: 16,
      ram_type: "DDR4",
      storage_gb: 512,
      storage_type: "SSD",
      gpu_type: "integrated",
      gpu_model: "Intel Iris Xe",
      vram_gb: null,
      screen_size_in: 14,
      resolution: "1920x1080",
      refresh_rate_hz: 60,
      weight_kg: 1.5,
      os: "Windows 11 Pro",
    },
    ports: ["USB-C"],
    accessories_included: ["Charger"],
    testing_checklist: [],
    default_warranty_months: 6,
    hsn_code: "8471",
    variants: [variant()],
    min_price_paise: 3_500_000,
    mrp_paise: 7_000_000,
    max_battery_health_pct: 92,
    min_grade_rank: 1,
    in_stock: true,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("catalog display helpers", () => {
  it("formats paise as GST-inclusive INR and computes discount", () => {
    expect(formatInr(3_500_000)).toContain("35,000");
    expect(formatInr(Number.NaN)).toBe("₹—");
    expect(discountPercent(3_500_000, 7_000_000)).toBe(50);
    expect(discountPercent(3_500_000, null)).toBe(0);
    expect(discountPercent(3_500_000, 3_500_000)).toBe(0);
  });
});

describe("parseCatalogFilters", () => {
  it("converts rupee URL params to paise and parses arrays", () => {
    const filters = parseCatalogFilters({
      use_case: "student,gaming",
      brand: "Dell",
      grade: "a,b",
      price_min: "30000",
      price_max: "50000",
      ram_gb: "8,16",
      storage_gb: "512",
      cpu_brand: "Intel",
      gpu_type: "dedicated",
      battery_min: "85",
      in_stock: "1",
      sort: "price_asc",
      page: "2",
    });

    expect(filters.use_case).toEqual(["student", "gaming"]);
    expect(filters.brand).toEqual(["Dell"]);
    expect(filters.grade).toEqual(["A", "B"]);
    expect(filters.price_min).toBe(3_000_000);
    expect(filters.price_max).toBe(5_000_000);
    expect(filters.ram_gb).toEqual([8, 16]);
    expect(filters.storage_gb).toEqual([512]);
    expect(filters.cpu_brand).toEqual(["intel"]);
    expect(filters.gpu_type).toBe("dedicated");
    expect(filters.battery_min).toBe(85);
    expect(filters.in_stock_only).toBe(true);
    expect(filters.sort).toBe("price_asc");
    expect(filters.page).toBe(2);
  });

  it("falls back to featured sort and ignores unknown use cases", () => {
    const filters = parseCatalogFilters({ sort: "relevance", use_case: "photography" });
    expect(filters.sort).toBe("featured");
    expect(filters.use_case).toEqual([]);
    expect(filters.page).toBe(1);
    expect(filters.page_size).toBe(12);
  });
});

describe("filterCatalog", () => {
  const dellBusiness = product();
  const gamingLaptop = product({
    id: "prod_2",
    handle: "asus-tuf-gaming",
    title: "ASUS TUF Gaming",
    brand: "ASUS",
    use_case_tags: ["gaming"],
    collection_handle: "gaming",
    badges: [],
    specs: {
      ...product().specs,
      gpu_type: "dedicated",
      gpu_model: "RTX 3050",
      vram_gb: 4,
      ram_gb: 16,
      storage_gb: 1024,
    },
    variants: [
      variant({
        id: "var_2",
        sku: "KL-2-B",
        grade_code: "B",
        grade_label: "Grade B",
        battery_health_pct: 84,
        price_paise: 5_200_000,
        mrp_paise: 9_000_000,
        warranty_months: 3,
      }),
    ],
    min_price_paise: 5_200_000,
    mrp_paise: 9_000_000,
    max_battery_health_pct: 84,
    created_at: "2026-02-01T00:00:00.000Z",
  });
  const studentBudget = product({
    id: "prod_3",
    handle: "acer-aspire-5",
    title: "Acer Aspire 5",
    brand: "Acer",
    use_case_tags: ["student"],
    collection_handle: "student",
    badges: [],
    specs: { ...product().specs, ram_gb: 8, storage_gb: 256 },
    variants: [
      variant({
        id: "var_3",
        sku: "KL-3-C",
        grade_code: "C",
        grade_label: "Grade C",
        battery_health_pct: 74,
        price_paise: 2_400_000,
        mrp_paise: 4_500_000,
        warranty_months: 3,
      }),
    ],
    min_price_paise: 2_400_000,
    mrp_paise: 4_500_000,
    max_battery_health_pct: 74,
    created_at: "2026-03-01T00:00:00.000Z",
  });
  const products = [dellBusiness, gamingLaptop, studentBudget];

  it("filters by use case, brand, grade, paise price and specs", () => {
    expect(filterCatalog(products, { use_case: ["student"] }).total).toBe(1);
    expect(filterCatalog(products, { brand: ["ASUS"] }).products[0]?.handle).toBe("asus-tuf-gaming");
    expect(filterCatalog(products, { grade: ["B"] }).total).toBe(1);
    expect(filterCatalog(products, { price_max: 3_000_000 }).products[0]?.handle).toBe("acer-aspire-5");
    expect(filterCatalog(products, { ram_gb: [8] }).total).toBe(1);
    expect(filterCatalog(products, { storage_gb: [1024] }).total).toBe(1);
    expect(filterCatalog(products, { cpu_brand: ["intel"] }).total).toBe(3);
    expect(filterCatalog(products, { gpu_type: "dedicated" }).total).toBe(1);
    expect(filterCatalog(products, { battery_min: 90 }).total).toBe(1);
    expect(filterCatalog(products, { warranty_min: 6 }).total).toBe(1);
    expect(filterCatalog(products, { collection: "gaming" }).total).toBe(1);
  });

  it("sorts by price, battery and newest", () => {
    expect(
      filterCatalog(products, { sort: "price_asc" }).products.map((item) => item.handle)
    ).toEqual(["acer-aspire-5", "dell-latitude-5420", "asus-tuf-gaming"]);
    expect(
      filterCatalog(products, { sort: "price_desc" }).products.map((item) => item.handle)
    ).toEqual(["asus-tuf-gaming", "dell-latitude-5420", "acer-aspire-5"]);
    expect(
      filterCatalog(products, { sort: "battery_desc" }).products.map((item) => item.handle)
    ).toEqual(["dell-latitude-5420", "asus-tuf-gaming", "acer-aspire-5"]);
    expect(
      filterCatalog(products, { sort: "newest" }).products.map((item) => item.handle)
    ).toEqual(["acer-aspire-5", "asus-tuf-gaming", "dell-latitude-5420"]);
  });

  it("paginates and returns facet counts", () => {
    const result = filterCatalog(products, { page: 2, page_size: 2 });
    expect(result.total).toBe(3);
    expect(result.page).toBe(2);
    expect(result.page_count).toBe(2);
    expect(result.page_size).toBe(2);
    expect(result.products).toHaveLength(1);
    expect(result.facets.brand.find((facet) => facet.value === "Dell")?.count).toBe(1);
    expect(result.facets.grade.find((facet) => facet.value === "C")?.label).toBe("Grade C");
  });
});

describe("CSV import validation", () => {
  it("accepts a valid row and converts rupees for validation", () => {
    const result = parseCatalogImportCsv(csvFile([{}]));
    expect(result.missingColumns).toEqual([]);
    expect(result.totalRows).toBe(1);
    expect(result.validRows).toBe(1);
    expect(result.errorRows).toBe(0);
    const data = result.rows[0].data!;
    expect(data.sku).toBe("KL-TEST-001");
    expect(data.price_inr).toBe(38900);
    expect(data.mrp_inr).toBe(62000);
    expect(data.use_case_tags).toEqual(["business", "student"]);
    expect(data.specs.ram_gb).toBe(16);
    expect(data.search_summary.length).toBeGreaterThan(10);
  });

  it("reports price higher than MRP and undefined grades as row errors", () => {
    const result = parseCatalogImportCsv(
      csvFile([
        { sku: "KL-TEST-001" },
        { sku: "KL-TEST-002", price_inr: "62000", mrp_inr: "55000" },
        { sku: "KL-TEST-003", grade: "D" },
      ])
    );
    expect(result.totalRows).toBe(3);
    expect(result.validRows).toBe(1);
    expect(result.errorRows).toBe(2);

    const priceRow = result.rows[1];
    expect(priceRow.valid).toBe(false);
    expect(priceRow.errors.some((error) => error.field === "price_inr")).toBe(true);

    const gradeRow = result.rows[2];
    expect(gradeRow.valid).toBe(false);
    expect(gradeRow.errors.some((error) => error.field === "grade")).toBe(true);

    const lines = formatImportReport(result);
    expect(lines[0]).toBe("Rows: 3 total, 1 valid, 2 errors");
    expect(lines.some((line) => line.includes("Row 3 (KL-TEST-002)"))).toBe(true);
  });

  it("flags duplicate SKUs and missing required columns", () => {
    const duplicate = parseCatalogImportCsv(csvFile([{ sku: "KL-DUP-001" }, { sku: "KL-DUP-001" }]));
    expect(duplicate.validRows).toBe(1);
    expect(duplicate.errorRows).toBe(1);
    expect(duplicate.rows[1].errors[0].message).toContain("duplicate sku");

    const missing = parseCatalogImportCsv("sku,title\nKL-X-001,Test laptop");
    expect(missing.missingColumns).toContain("price_inr");
    expect(missing.missingColumns).toContain("grade");
  });

  it("warns when price equals MRP and handles quoted CSV fields", () => {
    const quoted = [
      CATALOG_IMPORT_COLUMNS.join(","),
      csvRow({ title: '"Dell Latitude 5430, 14 inch"', price_inr: "55000", mrp_inr: "55000" }),
    ].join("\n");
    const result = parseCatalogImportCsv(quoted);
    expect(result.validRows).toBe(1);
    expect(result.rows[0].data?.title).toBe("Dell Latitude 5430, 14 inch");
    expect(result.rows[0].warnings.some((warning) => warning.includes("equals mrp_inr"))).toBe(true);
  });
});
