/**
 * Shared catalog contracts + CSV import validation (`DATABASE_SCHEMA.md` §5.1,
 * `PRD.md` FR-002/FR-003/FR-042, `UI_UX_SPEC.md` §1.3).
 *
 * API money fields are integer paise (`price_paise`, `mrp_paise`) per
 * `API_SPEC.md`. CSV import columns stay in whole rupees (`price_inr`,
 * `mrp_inr`) because spreadsheets are edited in rupees; the import step
 * converts rupees to paise. Medusa v2 stores prices in major currency units,
 * so seed values pass through unchanged when creating variants.
 */

export const USE_CASES = [
  "gaming",
  "student",
  "business",
  "creator",
  "lightweight",
] as const;

export type UseCase = (typeof USE_CASES)[number];

export const CATALOG_USE_CASE_LABELS: Record<UseCase, string> = {
  gaming: "Gaming",
  student: "Student / College",
  business: "Business / Office",
  creator: "Creator",
  lightweight: "Lightweight",
};

export interface CatalogCollection {
  handle: string;
  title: string;
  tagline: string;
  description: string;
  useCase?: UseCase;
  maxPricePaise?: number;
}

/**
 * Collections/categories seeded locally. Budget collections are price slices
 * (`<= maxPricePaise`), use-case collections match `use_case_tags`.
 */
export const CATALOG_COLLECTIONS: CatalogCollection[] = [
  {
    handle: "gaming",
    title: "Gaming laptops",
    tagline: "Dedicated graphics for smooth play",
    description:
      "Refurbished gaming laptops with dedicated graphics cards, tested cooling and honest battery numbers. Pick by the games you actually play.",
    useCase: "gaming",
  },
  {
    handle: "student",
    title: "Student / College laptops",
    tagline: "Reliable for classes, assignments and long library days",
    description:
      "Light-on-the-pocket refurbished laptops for college work, online classes and everyday browsing, with battery health shown upfront.",
    useCase: "student",
  },
  {
    handle: "business",
    title: "Business / Office laptops",
    tagline: "Comfortable keyboards and dependable builds for work",
    description:
      "Refurbished business-class laptops built for spreadsheets, email, video calls and everyday office work.",
    useCase: "business",
  },
  {
    handle: "creator",
    title: "Creator laptops",
    tagline: "More memory and graphics for editing and design",
    description:
      "Refurbished laptops for photo and video editing, design and coding, with clear specs explained in plain language.",
    useCase: "creator",
  },
  {
    handle: "lightweight",
    title: "Lightweight laptops",
    tagline: "Easy to carry to class, work or a cafe",
    description:
      "Refurbished laptops under roughly 1.6 kg for people who carry their machine every day.",
    useCase: "lightweight",
  },
  {
    handle: "under-30000",
    title: "Laptops under ₹30,000",
    tagline: "Useful everyday laptops on a tight budget",
    description:
      "Refurbished laptops priced under ₹30,000 — good for browsing, documents, online classes and light work.",
    maxPricePaise: 3000000,
  },
  {
    handle: "under-50000",
    title: "Laptops under ₹50,000",
    tagline: "More speed and memory without crossing ₹50,000",
    description:
      "Refurbished laptops under ₹50,000 for heavier multitasking, light gaming and creative work.",
    maxPricePaise: 5000000,
  },
];

export interface BudgetBucket {
  handle: string;
  label: string;
  min?: number;
  max?: number;
}

export const BUDGET_BUCKETS: BudgetBucket[] = [
  { handle: "under-30000", label: "Under ₹30,000", max: 30000 },
  { handle: "30000-50000", label: "₹30,000 – ₹50,000", min: 30000, max: 50000 },
  { handle: "50000-80000", label: "₹50,000 – ₹80,000", min: 50000, max: 80000 },
  { handle: "above-80000", label: "Above ₹80,000", min: 80000 },
];

export interface CatalogGrade {
  code: string;
  label: string;
  description: string;
  battery_health_min_pct: number;
  warranty_months_default: number;
  display_order: number;
  is_active: boolean;
}

export interface CatalogVariant {
  id: string;
  title: string;
  sku: string;
  grade_code: string;
  grade_label: string;
  grade_description: string;
  battery_health_pct: number;
  warranty_months: number;
  cosmetic_notes: string;
  accessories_included: string[];
  price_paise: number;
  mrp_paise: number | null;
  stock_qty: number;
  in_stock: boolean;
  is_active: boolean;
}

export interface CatalogSpecs {
  cpu_brand: string;
  cpu_family: string;
  cpu_model: string;
  ram_gb: number;
  ram_type: string;
  storage_gb: number;
  storage_type: string;
  gpu_type: string;
  gpu_model: string;
  vram_gb: number | null;
  screen_size_in: number;
  resolution: string;
  refresh_rate_hz: number | null;
  weight_kg: number;
  os: string;
}

export interface TestingChecklistItem {
  item: string;
  status: "Pass" | "Fail";
  note?: string;
}

export interface CatalogProduct {
  id: string;
  handle: string;
  title: string;
  brand: string;
  model: string;
  subtitle: string;
  description: string;
  search_summary: string;
  thumbnail: string;
  images: string[];
  use_case_tags: UseCase[];
  collection_handle: string | null;
  badges: string[];
  specs: CatalogSpecs;
  ports: string[];
  accessories_included: string[];
  testing_checklist: TestingChecklistItem[];
  default_warranty_months: number;
  hsn_code: string;
  variants: CatalogVariant[];
  min_price_paise: number;
  mrp_paise: number | null;
  max_battery_health_pct: number;
  min_grade_rank: number;
  in_stock: boolean;
  created_at?: string;
}

export interface CatalogResponse {
  products: CatalogProduct[];
  grades: CatalogGrade[];
  giftNote?: string;
  generated_at?: string;
}

export const DEFAULT_GRADES: CatalogGrade[] = [
  {
    code: "A",
    label: "Grade A — Excellent",
    description:
      "Looks and works great. At most faint signs of use you would have to look closely to notice.",
    battery_health_min_pct: 88,
    warranty_months_default: 6,
    display_order: 1,
    is_active: true,
  },
  {
    code: "B",
    label: "Grade B — Very good",
    description:
      "Clean and fully functional, with light scratches or scuffs on the lid or base that do not affect the screen.",
    battery_health_min_pct: 80,
    warranty_months_default: 6,
    display_order: 2,
    is_active: true,
  },
  {
    code: "C",
    label: "Grade C — Good",
    description:
      "Visible cosmetic marks such as dents or deeper scratches, priced lower. Screen, keyboard and internals are fully tested.",
    battery_health_min_pct: 70,
    warranty_months_default: 3,
    display_order: 3,
    is_active: true,
  },
];

// ---------------------------------------------------------------------------
// Currency / display helpers
// ---------------------------------------------------------------------------

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** Formats an integer paise amount as GST-inclusive INR display text. */
export function formatInr(paise: number): string {
  if (!Number.isFinite(paise)) return "₹—";
  return inrFormatter.format(Math.round(paise / 100));
}

export function discountPercent(pricePaise: number, mrpPaise: number | null): number {
  if (!mrpPaise || mrpPaise <= pricePaise || pricePaise <= 0) return 0;
  return Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100);
}

export function formatWeight(kg: number): string {
  if (!Number.isFinite(kg)) return "—";
  return `${kg.toFixed(2)} kg`;
}

export function formatScreen(sizeIn: number): string {
  if (!Number.isFinite(sizeIn)) return "—";
  return `${sizeIn.toFixed(1)}″`;
}

export function gradeRank(
  code: string,
  grades: Pick<CatalogGrade, "code" | "display_order">[]
): number {
  const found = grades.find((g) => g.code === code);
  return found ? found.display_order : 99;
}

export function brandList(products: CatalogProduct[]): string[] {
  return Array.from(new Set(products.map((p) => p.brand))).sort((a, b) =>
    a.localeCompare(b)
  );
}

// ---------------------------------------------------------------------------
// CSV parsing + import validation (FR-042)
// ---------------------------------------------------------------------------

export const CATALOG_IMPORT_COLUMNS = [
  "sku",
  "title",
  "brand",
  "model",
  "subtitle",
  "description",
  "cpu_brand",
  "cpu_family",
  "cpu_model",
  "ram_gb",
  "ram_type",
  "storage_gb",
  "storage_type",
  "gpu_type",
  "gpu_model",
  "vram_gb",
  "screen_size_in",
  "resolution",
  "refresh_rate_hz",
  "weight_kg",
  "os",
  "ports",
  "use_case_tags",
  "grade",
  "battery_health_pct",
  "warranty_months",
  "cosmetic_notes",
  "accessories_included",
  "testing_checklist",
  "mrp_inr",
  "price_inr",
  "stock_qty",
  "badges",
  "image_url",
  "search_summary",
] as const;

export const REQUIRED_IMPORT_COLUMNS = [
  "sku",
  "title",
  "brand",
  "model",
  "cpu_brand",
  "cpu_family",
  "cpu_model",
  "ram_gb",
  "ram_type",
  "storage_gb",
  "storage_type",
  "gpu_type",
  "gpu_model",
  "screen_size_in",
  "resolution",
  "weight_kg",
  "os",
  "use_case_tags",
  "grade",
  "battery_health_pct",
  "warranty_months",
  "mrp_inr",
  "price_inr",
  "stock_qty",
] as const;

export interface CatalogImportRow {
  sku: string;
  title: string;
  brand: string;
  model: string;
  subtitle: string;
  description: string;
  specs: CatalogSpecs;
  ports: string[];
  use_case_tags: UseCase[];
  grade: string;
  battery_health_pct: number;
  warranty_months: number;
  cosmetic_notes: string;
  accessories_included: string[];
  testing_checklist: TestingChecklistItem[];
  mrp_inr: number;
  price_inr: number;
  stock_qty: number;
  badges: string[];
  image_url: string | null;
  search_summary: string;
}

export interface ImportFieldError {
  field: string;
  message: string;
  value?: string;
}

export interface CatalogImportRowResult {
  rowNumber: number;
  sku: string | null;
  valid: boolean;
  errors: ImportFieldError[];
  warnings: string[];
  data: CatalogImportRow | null;
}

export interface CatalogImportParseResult {
  headers: string[];
  missingColumns: string[];
  rows: CatalogImportRowResult[];
  totalRows: number;
  validRows: number;
  errorRows: number;
}

/** Minimal RFC-4180 style CSV parser (quoted fields, escaped quotes, CRLF/LF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"' && field.length === 0) {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) rows.push(row);
  return rows;
}

function toRecord(headers: string[], cells: string[]): Record<string, string> {
  const record: Record<string, string> = {};
  headers.forEach((header, index) => {
    record[header] = (cells[index] ?? "").trim();
  });
  return record;
}

function splitList(value: string): string[] {
  return value
    .split(/[|;]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseNumberField(
  raw: string,
  field: string,
  errors: ImportFieldError[],
  options: { integer?: boolean; min?: number; max?: number; required?: boolean } = {}
): number | null {
  if (!raw) {
    if (options.required !== false) {
      errors.push({ field, message: `${field} is required`, value: raw });
    }
    return null;
  }
  const value = Number(raw);
  if (!Number.isFinite(value)) {
    errors.push({ field, message: `${field} must be a number (got "${raw}")`, value: raw });
    return null;
  }
  if (options.integer && !Number.isInteger(value)) {
    errors.push({ field, message: `${field} must be a whole number (got "${raw}")`, value: raw });
    return null;
  }
  if (options.min !== undefined && value < options.min) {
    errors.push({
      field,
      message: `${field} must be at least ${options.min} (got ${raw})`,
      value: raw,
    });
    return null;
  }
  if (options.max !== undefined && value > options.max) {
    errors.push({
      field,
      message: `${field} must be at most ${options.max} (got ${raw})`,
      value: raw,
    });
    return null;
  }
  return value;
}

function parseChecklist(raw: string): TestingChecklistItem[] {
  return splitList(raw)
    .map((entry) => {
      const [item, status, ...noteParts] = entry.split(":");
      const cleanStatus: TestingChecklistItem["status"] =
        (status ?? "Pass").trim().toLowerCase() === "fail" ? "Fail" : "Pass";
      return {
        item: (item ?? "").trim(),
        status: cleanStatus,
        ...(noteParts.length ? { note: noteParts.join(":").trim() } : {}),
      };
    })
    .filter((item) => item.item.length > 0);
}

export interface ValidateRowOptions {
  allowedGrades?: string[];
}

export function validateCatalogImportRow(
  raw: Record<string, string>,
  rowNumber: number,
  options: ValidateRowOptions = {}
): CatalogImportRowResult {
  const errors: ImportFieldError[] = [];
  const warnings: string[] = [];
  const allowedGrades = new Set(options.allowedGrades ?? ["A", "B", "C"]);

  const text = (field: string, opts: { required?: boolean; max?: number } = {}): string => {
    const value = (raw[field] ?? "").trim();
    if (opts.required !== false && !value) {
      errors.push({ field, message: `${field} is required`, value });
      return "";
    }
    if (opts.max && value.length > opts.max) {
      errors.push({
        field,
        message: `${field} must be ${opts.max} characters or fewer (got ${value.length})`,
        value: value.slice(0, 60),
      });
    }
    return value;
  };

  const skuRaw = text("sku");
  const sku = skuRaw.toUpperCase();
  if (skuRaw && !/^[A-Z0-9][A-Z0-9-]{2,}$/.test(sku)) {
    errors.push({
      field: "sku",
      message: "sku must use letters, numbers and hyphens only (e.g. KL-DELL-5420-A)",
      value: skuRaw,
    });
  }

  const title = text("title", { max: 120 });
  if (title && title.length < 5) {
    errors.push({ field: "title", message: "title must be at least 5 characters", value: title });
  }
  const brand = text("brand", { max: 40 });
  const model = text("model", { max: 80 });
  const subtitle = text("subtitle", { required: false, max: 160 });
  const description = text("description", { required: false, max: 4000 });
  const searchSummary = text("search_summary", { required: false, max: 400 });

  const cpuBrand = text("cpu_brand").toLowerCase();
  if (cpuBrand && !["intel", "amd", "apple", "qualcomm", "other"].includes(cpuBrand)) {
    errors.push({
      field: "cpu_brand",
      message: "cpu_brand must be one of intel, amd, apple, qualcomm, other",
      value: cpuBrand,
    });
  }
  const cpuFamily = text("cpu_family");
  const cpuModel = text("cpu_model");

  const ramGb = parseNumberField(raw.ram_gb ?? "", "ram_gb", errors, {
    integer: true,
    min: 4,
    max: 128,
  });
  const ramType = text("ram_type");
  const storageGb = parseNumberField(raw.storage_gb ?? "", "storage_gb", errors, {
    integer: true,
    min: 64,
    max: 8192,
  });
  const storageType = text("storage_type");
  if (storageType && !["SSD", "HDD", "eMMC"].includes(storageType)) {
    errors.push({
      field: "storage_type",
      message: "storage_type must be SSD, HDD or eMMC",
      value: storageType,
    });
  }
  const gpuType = text("gpu_type").toLowerCase();
  if (gpuType && !["integrated", "dedicated"].includes(gpuType)) {
    errors.push({
      field: "gpu_type",
      message: "gpu_type must be integrated or dedicated",
      value: gpuType,
    });
  }
  const gpuModel = text("gpu_model");
  const vramGb = parseNumberField(raw.vram_gb ?? "", "vram_gb", errors, {
    integer: true,
    min: 0,
    max: 32,
    required: false,
  });
  const screenSize = parseNumberField(raw.screen_size_in ?? "", "screen_size_in", errors, {
    min: 10,
    max: 20,
  });
  const resolution = text("resolution");
  if (resolution && !/^\d{3,4}\s*x\s*\d{3,4}$/i.test(resolution)) {
    errors.push({
      field: "resolution",
      message: "resolution should look like 1920x1080",
      value: resolution,
    });
  }
  const refreshRate = parseNumberField(raw.refresh_rate_hz ?? "", "refresh_rate_hz", errors, {
    integer: true,
    min: 30,
    max: 480,
    required: false,
  });
  const weightKg = parseNumberField(raw.weight_kg ?? "", "weight_kg", errors, {
    min: 0.5,
    max: 6,
  });
  const os = text("os");
  const ports = splitList(raw.ports ?? "");

  const useCaseValues = splitList(raw.use_case_tags ?? "").map((tag) => tag.toLowerCase());
  if (useCaseValues.length === 0) {
    errors.push({
      field: "use_case_tags",
      message: "use_case_tags is required (gaming | student | business | creator | lightweight)",
      value: raw.use_case_tags ?? "",
    });
  }
  for (const tag of useCaseValues) {
    if (!(USE_CASES as readonly string[]).includes(tag)) {
      errors.push({
        field: "use_case_tags",
        message: `unknown use case "${tag}" — use gaming, student, business, creator or lightweight`,
        value: tag,
      });
    }
  }

  const grade = text("grade").toUpperCase();
  if (grade && !allowedGrades.has(grade)) {
    errors.push({
      field: "grade",
      message: `grade "${grade}" is not defined — allowed: ${Array.from(allowedGrades).join(", ")}`,
      value: grade,
    });
  }
  const battery = parseNumberField(raw.battery_health_pct ?? "", "battery_health_pct", errors, {
    integer: true,
    min: 0,
    max: 100,
  });
  const warranty = parseNumberField(raw.warranty_months ?? "", "warranty_months", errors, {
    integer: true,
    min: 0,
    max: 36,
  });
  const cosmeticNotes = text("cosmetic_notes", { required: false, max: 2000 });
  const accessories = splitList(raw.accessories_included ?? "");
  if (accessories.length === 0) accessories.push("Charger");
  const checklist = parseChecklist(raw.testing_checklist ?? "");
  if (checklist.length === 0 && raw.testing_checklist) {
    warnings.push("testing_checklist entries were blank; no checklist stored");
  }

  const mrp = parseNumberField(raw.mrp_inr ?? "", "mrp_inr", errors, { integer: true, min: 1 });
  const price = parseNumberField(raw.price_inr ?? "", "price_inr", errors, {
    integer: true,
    min: 1,
  });
  if (mrp !== null && price !== null && price > mrp) {
    errors.push({
      field: "price_inr",
      message: `price_inr (${price}) cannot be higher than mrp_inr (${mrp})`,
      value: String(price),
    });
  }
  if (mrp !== null && price !== null && price === mrp) {
    warnings.push("price_inr equals mrp_inr — no discount will be shown");
  }
  const stockQty = parseNumberField(raw.stock_qty ?? "", "stock_qty", errors, {
    integer: true,
    min: 0,
    max: 100000,
  });
  const badges = splitList(raw.badges ?? "");
  const imageUrl = (raw.image_url ?? "").trim() || null;
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    errors.push({
      field: "image_url",
      message: "image_url must start with http:// or https://",
      value: imageUrl,
    });
  }

  if (errors.length > 0) {
    return { rowNumber, sku: sku || null, valid: false, errors, warnings, data: null };
  }

  const fallbackSummary =
    searchSummary ||
    `${brand} ${model} refurbished laptop with ${cpuFamily} ${cpuModel}, ${ramGb} GB RAM, ${storageGb} GB ${storageType}, ${gpuType === "dedicated" ? `${gpuModel} graphics` : "integrated graphics"} and a ${screenSize} inch screen. Grade ${grade}, ${battery}% battery health, ${warranty}-month warranty.`;

  const data: CatalogImportRow = {
    sku,
    title,
    brand,
    model,
    subtitle: subtitle || `${cpuFamily} ${cpuModel} · ${ramGb} GB RAM · ${storageGb} GB ${storageType}`,
    description:
      description ||
      `A tested, refurbished ${brand} ${model} for everyday use. Grade ${grade} condition with ${battery}% battery health and a ${warranty}-month warranty.`,
    specs: {
      cpu_brand: cpuBrand,
      cpu_family: cpuFamily,
      cpu_model: cpuModel,
      ram_gb: ramGb as number,
      ram_type: ramType,
      storage_gb: storageGb as number,
      storage_type: storageType,
      gpu_type: gpuType,
      gpu_model: gpuModel,
      vram_gb: vramGb,
      screen_size_in: screenSize as number,
      resolution: resolution.replace(/\s*x\s*/i, "x"),
      refresh_rate_hz: refreshRate,
      weight_kg: weightKg as number,
      os,
    },
    ports,
    use_case_tags: Array.from(new Set(useCaseValues)) as UseCase[],
    grade,
    battery_health_pct: battery as number,
    warranty_months: warranty as number,
    cosmetic_notes: cosmeticNotes || "Light signs of use consistent with the grade.",
    accessories_included: accessories,
    testing_checklist: checklist,
    mrp_inr: mrp as number,
    price_inr: price as number,
    stock_qty: stockQty as number,
    badges,
    image_url: imageUrl,
    search_summary: fallbackSummary,
  };

  return { rowNumber, sku, valid: true, errors, warnings, data };
}

/**
 * Parses and validates a full CSV import file. Row numbers are 1-based with
 * the header as row 1, matching spreadsheet row numbers.
 */
export function parseCatalogImportCsv(
  csvText: string,
  options: ValidateRowOptions = {}
): CatalogImportParseResult {
  const table = parseCsv(csvText);
  if (table.length === 0) {
    return {
      headers: [],
      missingColumns: [...REQUIRED_IMPORT_COLUMNS],
      rows: [],
      totalRows: 0,
      validRows: 0,
      errorRows: 0,
    };
  }

  const headers = table[0].map((header) => header.trim());
  const missingColumns = REQUIRED_IMPORT_COLUMNS.filter(
    (column) => !headers.includes(column)
  );
  const rows: CatalogImportRowResult[] = [];
  const seenSkus = new Map<string, number>();

  for (let index = 1; index < table.length; index += 1) {
    const record = toRecord(headers, table[index]);
    const result = validateCatalogImportRow(record, index + 1, options);
    if (result.valid && result.data) {
      const firstRow = seenSkus.get(result.data.sku);
      if (firstRow !== undefined) {
        const duplicateSku = result.data.sku;
        result.valid = false;
        result.data = null;
        result.errors.push({
          field: "sku",
          message: `duplicate sku ${duplicateSku} (first seen on row ${firstRow})`,
          value: duplicateSku,
        });
      } else {
        seenSkus.set(result.sku as string, result.rowNumber);
      }
    }
    rows.push(result);
  }

  return {
    headers,
    missingColumns,
    rows,
    totalRows: rows.length,
    validRows: rows.filter((row) => row.valid).length,
    errorRows: rows.filter((row) => !row.valid).length,
  };
}

/** Human-readable report lines used by the backend import script and tests. */
export function formatImportReport(parse: CatalogImportParseResult): string[] {
  const lines: string[] = [];
  lines.push(
    `Rows: ${parse.totalRows} total, ${parse.validRows} valid, ${parse.errorRows} error${parse.errorRows === 1 ? "" : "s"}`
  );
  if (parse.missingColumns.length > 0) {
    lines.push(`Missing required columns: ${parse.missingColumns.join(", ")}`);
  }
  for (const row of parse.rows) {
    if (row.valid) {
      lines.push(`✓ Row ${row.rowNumber} (${row.sku}): valid`);
    } else {
      lines.push(`✗ Row ${row.rowNumber} (${row.sku ?? "no sku"}): ${row.errors.length} error${row.errors.length === 1 ? "" : "s"}`);
      for (const error of row.errors) {
        lines.push(`    - ${error.field}: ${error.message}`);
      }
    }
    for (const warning of row.warnings) {
      lines.push(`    ! warning: ${warning}`);
    }
  }
  return lines;
}

/** Formats an array field for a CSV export or seed fixture. */
export function csvList(values: string[]): string {
  return values.join("|");
}

export function csvEscape(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
