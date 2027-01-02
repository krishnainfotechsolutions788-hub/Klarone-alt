import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import {
  CATALOG_IMPORT_COLUMNS,
  DEFAULT_GRADES,
  USE_CASES,
  csvEscape,
  csvList,
  formatImportReport,
  parseCatalogImportCsv,
  type CatalogGrade,
  type CatalogImportParseResult,
  type CatalogImportRow,
  type CatalogImportRowResult,
  type TestingChecklistItem,
  type UseCase,
} from "@klarone/shared";
import { CheckoutError, isRecord } from "./api";
import { getPg, rowsOf } from "./pg";
import {
  createCatalogProducts,
  ensureSalesChannelLinkedLocation,
  uploadCatalogImage,
  type CatalogWriteContext,
  type CatalogWriteProduct,
} from "./catalog-writer";
import { loadCatalog } from "./catalog-reader";
import { renderLaptopImagePng } from "./laptop-image";
import { enrichProductById } from "./search-enrichment";
import { REFURB_MODULE } from "../modules/refurb";

function shortId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// Grades
// ---------------------------------------------------------------------------

export interface GradeRecord {
  code: string;
  label: string;
  description: string;
  battery_health_min_pct: number;
  warranty_months_default: number;
  display_order: number;
  is_active: boolean;
}

function serializeGrade(row: any): GradeRecord {
  return {
    code: String(row.code),
    label: String(row.label),
    description: String(row.description ?? ""),
    battery_health_min_pct: asNumber(row.battery_health_min_pct),
    warranty_months_default: asNumber(row.warranty_months_default),
    display_order: asNumber(row.display_order),
    is_active: row.is_active !== false,
  };
}

export function normalizeGradeCode(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

function validateGradeFields(
  body: Record<string, unknown>,
  options: { partial: boolean }
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const has = (key: string) => body[key] !== undefined;

  if (!options.partial) {
    for (const required of ["code", "label"]) {
      if (!has(required)) {
        throw new CheckoutError("VALIDATION_ERROR", `${required} is required.`, {
          field: required,
        });
      }
    }
  }

  if (has("code")) {
    const code = normalizeGradeCode(body.code);
    if (!/^[A-Z0-9][A-Z0-9-]{0,7}$/.test(code)) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "code must be 1-8 uppercase letters, digits or hyphens.",
        { field: "code" }
      );
    }
    out.code = code;
  }
  if (has("label")) {
    const label = String(body.label ?? "").trim();
    if (!label || label.length > 60) {
      throw new CheckoutError("VALIDATION_ERROR", "label must be 1-60 characters.", {
        field: "label",
      });
    }
    out.label = label;
  }
  if (has("description")) {
    if (typeof body.description !== "string") {
      throw new CheckoutError("VALIDATION_ERROR", "description must be a string.", {
        field: "description",
      });
    }
    if (body.description.length > 1000) {
      throw new CheckoutError("VALIDATION_ERROR", "description must be 1000 characters or fewer.", {
        field: "description",
      });
    }
    out.description = body.description.trim();
  }
  if (has("battery_health_min_pct")) {
    const value = Number(body.battery_health_min_pct);
    if (!Number.isFinite(value) || value < 0 || value > 100 || !Number.isInteger(value)) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "battery_health_min_pct must be an integer between 0 and 100.",
        { field: "battery_health_min_pct" }
      );
    }
    out.battery_health_min_pct = value;
  }
  if (has("warranty_months_default")) {
    const value = Number(body.warranty_months_default);
    if (!Number.isFinite(value) || value < 0 || value > 60 || !Number.isInteger(value)) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "warranty_months_default must be an integer between 0 and 60.",
        { field: "warranty_months_default" }
      );
    }
    out.warranty_months_default = value;
  }
  if (has("display_order")) {
    const value = Number(body.display_order);
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new CheckoutError("VALIDATION_ERROR", "display_order must be an integer.", {
        field: "display_order",
      });
    }
    out.display_order = value;
  }
  if (has("is_active")) {
    if (typeof body.is_active !== "boolean") {
      throw new CheckoutError("VALIDATION_ERROR", "is_active must be a boolean.", {
        field: "is_active",
      });
    }
    out.is_active = body.is_active;
  }
  return out;
}

export async function listRefurbGrades(container: MedusaContainer): Promise<GradeRecord[]> {
  const pg = getPg(container);
  const rows = rowsOf(
    await pg.raw(
      `select code, label, description, battery_health_min_pct, warranty_months_default,
              display_order, is_active
         from "refurb_grade"
        where deleted_at is null
        order by display_order asc, code asc`
    )
  );
  return rows.map(serializeGrade);
}

export async function getRefurbGrade(
  container: MedusaContainer,
  rawCode: string
): Promise<GradeRecord | null> {
  const pg = getPg(container);
  const code = normalizeGradeCode(rawCode);
  const rows = rowsOf(
    await pg.raw(
      `select code, label, description, battery_health_min_pct, warranty_months_default,
              display_order, is_active
         from "refurb_grade"
        where code = ? and deleted_at is null
        limit 1`,
      [code]
    )
  );
  return rows[0] ? serializeGrade(rows[0]) : null;
}

export async function createRefurbGrade(
  container: MedusaContainer,
  body: Record<string, unknown>
): Promise<GradeRecord> {
  const pg = getPg(container);
  const input = validateGradeFields(body, { partial: false });
  const code = String(input.code);
  const existing = rowsOf<{ code: string; deleted_at: string | null }>(
    await pg.raw(`select code, deleted_at from "refurb_grade" where code = ? limit 1`, [code])
  )[0];
  if (existing && !existing.deleted_at) {
    throw new CheckoutError("CONFLICT", `Grade ${code} already exists.`, {
      reason: "grade_already_exists",
      code,
    });
  }
  const maxOrderRows = rowsOf<{ max: number }>(
    await pg.raw(
      `select coalesce(max(display_order), 0)::int as max from "refurb_grade" where deleted_at is null`
    )
  );
  const defaultOrder = Number(maxOrderRows[0]?.max ?? 0) + 1;

  if (existing) {
    const rows = rowsOf(
      await pg.raw(
        `update "refurb_grade"
            set label = ?, description = ?, battery_health_min_pct = ?,
                warranty_months_default = ?, display_order = ?, is_active = ?,
                deleted_at = null, updated_at = now()
          where code = ?
          returning code, label, description, battery_health_min_pct,
                    warranty_months_default, display_order, is_active`,
        [
          input.label,
          input.description ?? "",
          input.battery_health_min_pct ?? 0,
          input.warranty_months_default ?? 6,
          input.display_order ?? defaultOrder,
          input.is_active ?? true,
          code,
        ]
      )
    );
    return serializeGrade(rows[0]);
  }

  const rows = rowsOf(
    await pg.raw(
      `insert into "refurb_grade"
         (code, label, description, battery_health_min_pct, warranty_months_default,
          display_order, is_active, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, now(), now())
       returning code, label, description, battery_health_min_pct,
                 warranty_months_default, display_order, is_active`,
      [
        code,
        input.label,
        input.description ?? "",
        input.battery_health_min_pct ?? 0,
        input.warranty_months_default ?? 6,
        input.display_order ?? defaultOrder,
        input.is_active ?? true,
      ]
    )
  );
  return serializeGrade(rows[0]);
}

export async function updateRefurbGrade(
  container: MedusaContainer,
  rawCode: string,
  body: Record<string, unknown>
): Promise<{ before: GradeRecord; after: GradeRecord }> {
  const pg = getPg(container);
  const code = normalizeGradeCode(rawCode);
  const before = await getRefurbGrade(container, code);
  if (!before) throw new CheckoutError("NOT_FOUND", "Grade not found.");
  const input = validateGradeFields(body, { partial: true });
  if (
    input.code !== undefined &&
    String(input.code) !== code &&
    body.code !== undefined &&
    String(body.code).trim().toUpperCase() !== code
  ) {
    // Renaming the PK is supported only when the new code is not taken.
    const nextCode = String(input.code);
    const conflict = rowsOf<{ code: string; deleted_at: string | null }>(
      await pg.raw(`select code, deleted_at from "refurb_grade" where code = ? limit 1`, [nextCode])
    )[0];
    if (conflict && !conflict.deleted_at) {
      throw new CheckoutError("CONFLICT", `Grade ${nextCode} already exists.`, {
        reason: "grade_already_exists",
        code: nextCode,
      });
    }
    if (conflict && conflict.deleted_at) {
      throw new CheckoutError("CONFLICT", `Grade ${nextCode} was previously deleted.`, {
        reason: "grade_code_retired",
        code: nextCode,
      });
    }
    await pg.raw(`update "refurb_grade" set code = ?, updated_at = now() where code = ?`, [
      nextCode,
      code,
    ]);
    await pg.raw(
      `update "refurb_variant_profile" set condition_grade_code = ?, updated_at = now()
        where condition_grade_code = ? and deleted_at is null`,
      [nextCode, code]
    );
    input.code = nextCode;
  }
  const sets: string[] = [];
  const params: unknown[] = [];
  const push = (column: string, value: unknown) => {
    sets.push(`"${column}" = ?`);
    params.push(value);
  };
  if (input.label !== undefined) push("label", input.label);
  if (input.description !== undefined) push("description", input.description);
  if (input.battery_health_min_pct !== undefined) {
    push("battery_health_min_pct", input.battery_health_min_pct);
  }
  if (input.warranty_months_default !== undefined) {
    push("warranty_months_default", input.warranty_months_default);
  }
  if (input.display_order !== undefined) push("display_order", input.display_order);
  if (input.is_active !== undefined) push("is_active", input.is_active);
  const finalCode = String(input.code ?? code);
  if (sets.length > 0) {
    sets.push(`updated_at = now()`);
    await pg.raw(
      `update "refurb_grade" set ${sets.join(", ")} where code = ?`,
      [...params, finalCode]
    );
  }
  const after = await getRefurbGrade(container, finalCode);
  return { before, after: after ?? before };
}

export async function deleteRefurbGrade(
  container: MedusaContainer,
  rawCode: string
): Promise<{ before: GradeRecord; code: string }> {
  const pg = getPg(container);
  const code = normalizeGradeCode(rawCode);
  const before = await getRefurbGrade(container, code);
  if (!before) throw new CheckoutError("NOT_FOUND", "Grade not found.");
  const usage = rowsOf<{ count: number }>(
    await pg.raw(
      `select count(*)::int as count from "refurb_variant_profile"
        where condition_grade_code = ? and deleted_at is null`,
      [code]
    )
  );
  const count = Number(usage[0]?.count ?? 0);
  if (count > 0) {
    throw new CheckoutError(
      "CONFLICT",
      `Grade ${code} is used by ${count} variant(s) and cannot be deleted.`,
      { reason: "grade_in_use", code, variants: count }
    );
  }
  await pg.raw(
    `update "refurb_grade" set deleted_at = now(), is_active = false, updated_at = now()
      where code = ? and deleted_at is null`,
    [code]
  );
  return { before, code };
}

// ---------------------------------------------------------------------------
// Product / variant refurb profiles
// ---------------------------------------------------------------------------

const SPEC_FIELDS = [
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
] as const;

const PRODUCT_PROFILE_FIELDS = new Set<string>([
  "brand",
  "model",
  ...SPEC_FIELDS,
  "ports",
  "use_case_tags",
  "search_summary",
  "accessories_included",
  "testing_checklist",
  "hsn_code",
  "default_warranty_months",
]);

function requireCleanString(value: unknown, field: string, max: number, allowEmpty = false): string {
  if (typeof value !== "string") {
    throw new CheckoutError("VALIDATION_ERROR", `${field} must be a string.`, { field });
  }
  const trimmed = value.trim();
  if (!allowEmpty && !trimmed) {
    throw new CheckoutError("VALIDATION_ERROR", `${field} cannot be empty.`, { field });
  }
  if (trimmed.length > max) {
    throw new CheckoutError("VALIDATION_ERROR", `${field} must be ${max} characters or fewer.`, {
      field,
    });
  }
  return trimmed;
}

function requireIntInRange(
  value: unknown,
  field: string,
  min: number,
  max: number,
  nullable = false
): number | null {
  if (value === null) {
    if (nullable) return null;
    throw new CheckoutError("VALIDATION_ERROR", `${field} cannot be null.`, { field });
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      `${field} must be an integer between ${min} and ${max}.`,
      { field }
    );
  }
  return parsed;
}

function requireFloatInRange(
  value: unknown,
  field: string,
  min: number,
  max: number,
  nullable = false
): number | null {
  if (value === null) {
    if (nullable) return null;
    throw new CheckoutError("VALIDATION_ERROR", `${field} cannot be null.`, { field });
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      `${field} must be a number between ${min} and ${max}.`,
      { field }
    );
  }
  return parsed;
}

function requireStringArray(
  value: unknown,
  field: string,
  maxItems: number,
  maxLength: number
): string[] {
  if (!Array.isArray(value)) {
    throw new CheckoutError("VALIDATION_ERROR", `${field} must be an array of strings.`, {
      field,
    });
  }
  if (value.length > maxItems) {
    throw new CheckoutError("VALIDATION_ERROR", `${field} may contain at most ${maxItems} items.`, {
      field,
    });
  }
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") {
      throw new CheckoutError("VALIDATION_ERROR", `${field} must contain only strings.`, {
        field,
      });
    }
    const clean = item.trim();
    if (!clean) continue;
    if (clean.length > maxLength) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        `${field} entries must be ${maxLength} characters or fewer.`,
        { field }
      );
    }
    if (!out.includes(clean)) out.push(clean);
  }
  return out;
}

function validateProductPatch(body: Record<string, unknown>): {
  columns: Record<string, unknown>;
  specOverrides: Record<string, unknown>;
  searchImpact: boolean;
} {
  const columns: Record<string, unknown> = {};
  const specOverrides: Record<string, unknown> = {};
  let searchImpact = false;

  for (const [key, raw] of Object.entries(body)) {
    if (!PRODUCT_PROFILE_FIELDS.has(key)) {
      throw new CheckoutError("VALIDATION_ERROR", `Unknown field "${key}".`, { field: key });
    }
    let value: unknown;
    switch (key) {
      case "brand":
        value = requireCleanString(raw, key, 80);
        break;
      case "model":
        value = requireCleanString(raw, key, 120);
        break;
      case "cpu_brand": {
        const clean = requireCleanString(raw, key, 40).toLowerCase();
        if (!["intel", "amd", "apple", "qualcomm", "other"].includes(clean)) {
          throw new CheckoutError(
            "VALIDATION_ERROR",
            "cpu_brand must be one of intel, amd, apple, qualcomm, other.",
            { field: key }
          );
        }
        value = clean;
        break;
      }
      case "cpu_family":
        value = requireCleanString(raw, key, 80);
        break;
      case "cpu_model":
        value = requireCleanString(raw, key, 120);
        break;
      case "ram_gb":
        value = requireIntInRange(raw, key, 1, 512);
        break;
      case "ram_type":
        value = requireCleanString(raw, key, 40);
        break;
      case "storage_gb":
        value = requireIntInRange(raw, key, 1, 32768);
        break;
      case "storage_type":
        value = requireCleanString(raw, key, 40);
        break;
      case "gpu_type": {
        const clean = requireCleanString(raw, key, 30).toLowerCase();
        if (!["integrated", "dedicated"].includes(clean)) {
          throw new CheckoutError("VALIDATION_ERROR", "gpu_type must be integrated or dedicated.", {
            field: key,
          });
        }
        value = clean;
        break;
      }
      case "gpu_model":
        value = requireCleanString(raw, key, 120);
        break;
      case "vram_gb":
        value = requireIntInRange(raw, key, 0, 128, true);
        break;
      case "screen_size_in":
        value = requireFloatInRange(raw, key, 5, 40);
        break;
      case "resolution":
        value = requireCleanString(raw, key, 40);
        break;
      case "refresh_rate_hz":
        value = requireIntInRange(raw, key, 30, 480, true);
        break;
      case "weight_kg":
        value = requireFloatInRange(raw, key, 0.1, 15);
        break;
      case "os":
        value = requireCleanString(raw, key, 80);
        break;
      case "ports":
        value = requireStringArray(raw, key, 40, 80);
        break;
      case "use_case_tags": {
        const tags = requireStringArray(raw, key, 10, 40).map((tag) => tag.toLowerCase());
        if (tags.length === 0) {
          throw new CheckoutError("VALIDATION_ERROR", "use_case_tags needs at least one tag.", {
            field: key,
          });
        }
        for (const tag of tags) {
          if (!(USE_CASES as readonly string[]).includes(tag)) {
            throw new CheckoutError(
              "VALIDATION_ERROR",
              `Unknown use case "${tag}". Allowed: ${USE_CASES.join(", ")}.`,
              { field: key, value: tag }
            );
          }
        }
        value = tags;
        break;
      }
      case "search_summary":
        value = requireCleanString(raw, key, 500, true);
        break;
      case "accessories_included":
        value = requireStringArray(raw, key, 40, 100);
        break;
      case "testing_checklist": {
        if (!Array.isArray(raw)) {
          throw new CheckoutError("VALIDATION_ERROR", "testing_checklist must be an array.", {
            field: key,
          });
        }
        if (raw.length > 60) {
          throw new CheckoutError(
            "VALIDATION_ERROR",
            "testing_checklist may contain at most 60 items.",
            { field: key }
          );
        }
        const checklist: TestingChecklistItem[] = [];
        for (const entry of raw) {
          if (!isRecord(entry)) {
            throw new CheckoutError(
              "VALIDATION_ERROR",
              "testing_checklist entries must be objects with item and status.",
              { field: key }
            );
          }
          const item = requireCleanString(entry.item, "testing_checklist.item", 200);
          const statusRaw = typeof entry.status === "string" ? entry.status.trim() : "Pass";
          const status = statusRaw.toLowerCase() === "fail" ? "Fail" : "Pass";
          const note =
            typeof entry.note === "string" && entry.note.trim()
              ? entry.note.trim().slice(0, 300)
              : undefined;
          checklist.push({ item, status, ...(note ? { note } : {}) });
        }
        value = checklist;
        break;
      }
      case "hsn_code": {
        const clean = requireCleanString(raw, key, 12);
        if (!/^\d{4,8}$/.test(clean)) {
          throw new CheckoutError("VALIDATION_ERROR", "hsn_code must be 4-8 digits.", {
            field: key,
          });
        }
        value = clean;
        break;
      }
      case "default_warranty_months":
        value = requireIntInRange(raw, key, 0, 60);
        break;
      default:
        break;
    }
    columns[key] = value;
    if ((SPEC_FIELDS as readonly string[]).includes(key)) specOverrides[key] = value;
    searchImpact = true;
  }
  return { columns, specOverrides, searchImpact };
}

export interface ProductProfileRecord {
  product_id: string;
  brand: string;
  model: string;
  specs: Record<string, unknown>;
  ports: string[];
  use_case_tags: string[];
  search_summary: string;
  accessories_included: string[];
  testing_checklist: TestingChecklistItem[];
  hsn_code: string;
  default_warranty_months: number;
  enrichment_status: string;
  enrichment_error: string | null;
  enrichment_version: number;
  manual_overrides: Record<string, unknown>;
  updated_at: string | null;
}

function serializeProductProfile(row: any): ProductProfileRecord {
  return {
    product_id: String(row.product_id),
    brand: String(row.brand),
    model: String(row.model),
    specs: {
      cpu_brand: row.cpu_brand,
      cpu_family: row.cpu_family,
      cpu_model: row.cpu_model,
      ram_gb: asNumber(row.ram_gb),
      ram_type: row.ram_type,
      storage_gb: asNumber(row.storage_gb),
      storage_type: row.storage_type,
      gpu_type: row.gpu_type,
      gpu_model: row.gpu_model,
      vram_gb: row.vram_gb === null || row.vram_gb === undefined ? null : asNumber(row.vram_gb),
      screen_size_in: asNumber(row.screen_size_in),
      resolution: row.resolution,
      refresh_rate_hz:
        row.refresh_rate_hz === null || row.refresh_rate_hz === undefined
          ? null
          : asNumber(row.refresh_rate_hz),
      weight_kg: asNumber(row.weight_kg),
      os: row.os,
    },
    ports: Array.isArray(row.ports) ? row.ports.map(String) : [],
    use_case_tags: Array.isArray(row.use_case_tags) ? row.use_case_tags.map(String) : [],
    search_summary: String(row.search_summary ?? ""),
    accessories_included: Array.isArray(row.accessories_included)
      ? row.accessories_included.map(String)
      : [],
    testing_checklist: Array.isArray(row.testing_checklist)
      ? (row.testing_checklist as TestingChecklistItem[])
      : [],
    hsn_code: String(row.hsn_code ?? "8471"),
    default_warranty_months: asNumber(row.default_warranty_months, 6),
    enrichment_status: String(row.enrichment_status ?? "pending"),
    enrichment_error: row.enrichment_error ?? null,
    enrichment_version: asNumber(row.enrichment_version),
    manual_overrides: isRecord(row.manual_overrides) ? row.manual_overrides : {},
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function getProductRefurbProfile(
  container: MedusaContainer,
  productId: string
): Promise<ProductProfileRecord | null> {
  const pg = getPg(container);
  const rows = rowsOf(
    await pg.raw(
      `select * from "refurb_product_profile" where product_id = ? and deleted_at is null limit 1`,
      [productId]
    )
  );
  return rows[0] ? serializeProductProfile(rows[0]) : null;
}

export async function updateProductRefurbProfile(
  container: MedusaContainer,
  productId: string,
  body: Record<string, unknown>,
  actorUserId: string | null
): Promise<{ before: ProductProfileRecord; after: ProductProfileRecord }> {
  const pg = getPg(container);
  const before = await getProductRefurbProfile(container, productId);
  if (!before) throw new CheckoutError("NOT_FOUND", "Product refurb profile not found.");
  if (!isRecord(body) || Object.keys(body).length === 0) {
    throw new CheckoutError("VALIDATION_ERROR", "Provide at least one field to update.");
  }
  const { columns, specOverrides } = validateProductPatch(body);

  const existingOverrides = before.manual_overrides;
  const nextOverrides: Record<string, unknown> = { ...existingOverrides };
  if (columns.search_summary !== undefined) {
    nextOverrides.search_summary = columns.search_summary;
  }
  if (columns.use_case_tags !== undefined) {
    nextOverrides.use_case_tags = columns.use_case_tags;
  }
  if (Object.keys(specOverrides).length > 0) {
    const priorSpecs = isRecord(existingOverrides.specs) ? existingOverrides.specs : {};
    nextOverrides.specs = { ...priorSpecs, ...specOverrides };
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  const jsonColumns = new Set([
    "ports",
    "testing_checklist",
    "manual_overrides",
    "specs_raw",
  ]);
  const arrayColumns = new Set(["use_case_tags", "accessories_included"]);
  for (const [key, value] of Object.entries(columns)) {
    if (jsonColumns.has(key)) {
      sets.push(`"${key}" = ?::jsonb`);
      params.push(value === null ? null : JSON.stringify(value));
    } else if (arrayColumns.has(key)) {
      sets.push(`"${key}" = ?::text[]`);
      params.push(value);
    } else {
      sets.push(`"${key}" = ?`);
      params.push(value);
    }
  }
  sets.push(`"manual_overrides" = ?::jsonb`);
  params.push(JSON.stringify(nextOverrides));
  sets.push(
    `"enrichment_status" = 'pending'`,
    `"enrichment_error" = null`,
    `"updated_at" = now()`
  );
  await pg.raw(
    `update "refurb_product_profile" set ${sets.join(", ")}
      where product_id = ? and deleted_at is null`,
    [...params, productId]
  );
  const after = await getProductRefurbProfile(container, productId);
  return { before, after: after ?? before };
}

const VARIANT_PROFILE_FIELDS = new Set<string>([
  "condition_grade_code",
  "grade",
  "battery_health_pct",
  "cosmetic_notes",
  "warranty_months",
  "serial_or_asset_ref",
  "accessories_included",
  "is_active",
]);

export interface VariantProfileRecord {
  variant_id: string;
  condition_grade_code: string;
  battery_health_pct: number;
  cosmetic_notes: string | null;
  warranty_months: number;
  serial_or_asset_ref: string | null;
  accessories_included: string[] | null;
  is_active: boolean;
  updated_at?: string | null;
}

function serializeVariantProfile(row: any): VariantProfileRecord {
  return {
    variant_id: String(row.variant_id),
    condition_grade_code: String(row.condition_grade_code),
    battery_health_pct: asNumber(row.battery_health_pct),
    cosmetic_notes: row.cosmetic_notes ?? null,
    warranty_months: asNumber(row.warranty_months),
    serial_or_asset_ref: row.serial_or_asset_ref ?? null,
    accessories_included: Array.isArray(row.accessories_included)
      ? row.accessories_included.map(String)
      : null,
    is_active: row.is_active !== false,
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

export async function getVariantRefurbProfile(
  container: MedusaContainer,
  variantId: string
): Promise<VariantProfileRecord | null> {
  const pg = getPg(container);
  const rows = rowsOf(
    await pg.raw(
      `select * from "refurb_variant_profile" where variant_id = ? and deleted_at is null limit 1`,
      [variantId]
    )
  );
  return rows[0] ? serializeVariantProfile(rows[0]) : null;
}

export async function updateVariantRefurbProfile(
  container: MedusaContainer,
  variantId: string,
  body: Record<string, unknown>
): Promise<{ before: VariantProfileRecord; after: VariantProfileRecord }> {
  const pg = getPg(container);
  if (!isRecord(body) || Object.keys(body).length === 0) {
    throw new CheckoutError("VALIDATION_ERROR", "Provide at least one field to update.");
  }
  const before = await getVariantRefurbProfile(container, variantId);
  if (!before) throw new CheckoutError("NOT_FOUND", "Variant refurb profile not found.");

  const updates: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(body)) {
    if (!VARIANT_PROFILE_FIELDS.has(key)) {
      throw new CheckoutError("VALIDATION_ERROR", `Unknown field "${key}".`, { field: key });
    }
    switch (key) {
      case "condition_grade_code":
      case "grade": {
        const code = normalizeGradeCode(raw);
        if (!code) {
          throw new CheckoutError("VALIDATION_ERROR", "condition_grade_code is required.", {
            field: "condition_grade_code",
          });
        }
        const grade = await getRefurbGrade(container, code);
        if (!grade) {
          throw new CheckoutError("VALIDATION_ERROR", `Grade ${code} does not exist.`, {
            field: "condition_grade_code",
            code,
          });
        }
        if (!grade.is_active && code !== before.condition_grade_code) {
          throw new CheckoutError("VALIDATION_ERROR", `Grade ${code} is inactive.`, {
            field: "condition_grade_code",
            code,
          });
        }
        updates.condition_grade_code = code;
        break;
      }
      case "battery_health_pct": {
        const value = requireIntInRange(raw, key, 0, 100);
        updates.battery_health_pct = value;
        break;
      }
      case "cosmetic_notes": {
        if (raw === null) {
          updates.cosmetic_notes = null;
        } else if (typeof raw !== "string") {
          throw new CheckoutError("VALIDATION_ERROR", "cosmetic_notes must be a string or null.", {
            field: key,
          });
        } else if (raw.length > 2000) {
          throw new CheckoutError(
            "VALIDATION_ERROR",
            "cosmetic_notes must be 2000 characters or fewer.",
            { field: key }
          );
        } else {
          updates.cosmetic_notes = raw.trim() || null;
        }
        break;
      }
      case "warranty_months":
        updates.warranty_months = requireIntInRange(raw, key, 0, 60);
        break;
      case "serial_or_asset_ref": {
        if (raw === null) {
          updates.serial_or_asset_ref = null;
        } else if (typeof raw !== "string") {
          throw new CheckoutError(
            "VALIDATION_ERROR",
            "serial_or_asset_ref must be a string or null.",
            { field: key }
          );
        } else if (raw.length > 120) {
          throw new CheckoutError(
            "VALIDATION_ERROR",
            "serial_or_asset_ref must be 120 characters or fewer.",
            { field: key }
          );
        } else {
          updates.serial_or_asset_ref = raw.trim() || null;
        }
        break;
      }
      case "accessories_included": {
        if (raw === null) {
          updates.accessories_included = null;
        } else {
          updates.accessories_included = requireStringArray(raw, key, 40, 100);
        }
        break;
      }
      case "is_active": {
        if (typeof raw !== "boolean") {
          throw new CheckoutError("VALIDATION_ERROR", "is_active must be a boolean.", {
            field: key,
          });
        }
        updates.is_active = raw;
        break;
      }
      default:
        break;
    }
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  for (const [key, value] of Object.entries(updates)) {
    if (key === "accessories_included") {
      sets.push(`"accessories_included" = ?::jsonb`);
      params.push(value === null ? null : JSON.stringify(value));
    } else {
      sets.push(`"${key}" = ?`);
      params.push(value);
    }
  }
  sets.push(`"updated_at" = now()`);
  await pg.raw(
    `update "refurb_variant_profile" set ${sets.join(", ")}
      where variant_id = ? and deleted_at is null`,
    [...params, variantId]
  );
  const after = await getVariantRefurbProfile(container, variantId);
  return { before, after: after ?? before };
}

export async function enrichProductAdmin(
  container: MedusaContainer,
  productId: string
): Promise<{ product_id: string; indexed: boolean; embedding: boolean; handle?: string; error?: string }> {
  const pg = getPg(container);
  const exists = rowsOf<{ id: string }>(
    await pg.raw(`select id from "product" where id = ? and deleted_at is null limit 1`, [productId])
  );
  if (!exists[0]) throw new CheckoutError("NOT_FOUND", "Product not found.");
  const result = await enrichProductById(container, productId, { force: true, reembed: true });
  return { product_id: productId, ...result };
}

// ---------------------------------------------------------------------------
// Catalog quality
// ---------------------------------------------------------------------------

const REQUIRED_PROFILE_FIELDS: Array<{ key: string; kind: "text" | "number" }> = [
  { key: "brand", kind: "text" },
  { key: "model", kind: "text" },
  { key: "cpu_brand", kind: "text" },
  { key: "cpu_family", kind: "text" },
  { key: "cpu_model", kind: "text" },
  { key: "ram_gb", kind: "number" },
  { key: "ram_type", kind: "text" },
  { key: "storage_gb", kind: "number" },
  { key: "storage_type", kind: "text" },
  { key: "gpu_type", kind: "text" },
  { key: "gpu_model", kind: "text" },
  { key: "screen_size_in", kind: "number" },
  { key: "resolution", kind: "text" },
  { key: "weight_kg", kind: "number" },
  { key: "os", kind: "text" },
];

export interface CatalogQualityItem {
  product_id: string;
  handle: string;
  title: string;
  status: string;
  thumbnail_present: boolean;
  image_count: number;
  profile_present: boolean;
  enrichment_status: string;
  enrichment_error: string | null;
  enrichment_version: number;
  search_document_present: boolean;
  embedding_present: boolean;
  index_version: number | null;
  missing_spec_fields: string[];
  issues: string[];
  use_case_tags: string[];
  updated_at: string | null;
}

export async function getCatalogQuality(
  container: MedusaContainer,
  filters: { issue?: string; q?: string; limit?: number; offset?: number } = {}
) {
  const pg = getPg(container);
  const rows = rowsOf<any>(
    await pg.raw(
      `select p.id as id, p.handle, p.title, p.status, p.thumbnail,
              pp.product_id as profile_product_id,
              pp.brand, pp.model, pp.cpu_brand, pp.cpu_family, pp.cpu_model,
              pp.ram_gb, pp.ram_type, pp.storage_gb, pp.storage_type,
              pp.gpu_type, pp.gpu_model, pp.vram_gb, pp.screen_size_in,
              pp.resolution, pp.refresh_rate_hz, pp.weight_kg, pp.os,
              pp.ports, pp.use_case_tags, pp.search_summary,
              pp.accessories_included, pp.testing_checklist, pp.hsn_code,
              pp.default_warranty_months, pp.enrichment_status, pp.enrichment_version,
              pp.enrichment_error, pp.updated_at as profile_updated_at,
              sd.product_id as search_product_id, sd.embedding_model,
              sd.index_version, sd.updated_at as search_updated_at,
              (select count(*)::int from "image" pi
                where pi.product_id = p.id and pi.deleted_at is null) as image_count
         from "product" p
         left join "refurb_product_profile" pp
           on pp.product_id = p.id and pp.deleted_at is null
         left join "search_document" sd
           on sd.product_id = p.id and sd.deleted_at is null
        where p.deleted_at is null
        order by p.created_at desc`
    )
  );

  const items: CatalogQualityItem[] = rows.map((row) => {
    const profilePresent = Boolean(row.profile_product_id);
    const missingSpecFields: string[] = [];
    if (!profilePresent) {
      missingSpecFields.push("profile");
    } else {
      for (const field of REQUIRED_PROFILE_FIELDS) {
        const value = row[field.key];
        if (field.kind === "number") {
          if (value === null || value === undefined || !(Number(value) > 0)) {
            missingSpecFields.push(field.key);
          }
        } else if (value === null || value === undefined || !String(value).trim()) {
          missingSpecFields.push(field.key);
        }
      }
    }
    const imageCount = Number(row.image_count ?? 0);
    const tags = Array.isArray(row.use_case_tags) ? row.use_case_tags.map(String) : [];
    const summary = String(row.search_summary ?? "").trim();
    const enrichmentStatus = profilePresent
      ? String(row.enrichment_status ?? "pending")
      : "missing";
    const issues: string[] = [];
    if (!profilePresent) issues.push("missing_profile");
    if (missingSpecFields.length > 0) issues.push("missing_specs");
    if (imageCount === 0) issues.push("missing_images");
    if (tags.length === 0) issues.push("untagged");
    if (profilePresent && !summary) issues.push("missing_summary");
    if (enrichmentStatus === "failed" || enrichmentStatus === "needs_review") {
      issues.push("enrichment_failed");
    }
    if (
      !profilePresent ||
      ["pending", "processing"].includes(enrichmentStatus) ||
      !row.search_product_id ||
      !row.embedding_model
    ) {
      issues.push("enrichment_stale");
    }
    return {
      product_id: String(row.id),
      handle: String(row.handle ?? ""),
      title: String(row.title ?? ""),
      status: String(row.status ?? ""),
      thumbnail_present: Boolean(row.thumbnail),
      image_count: imageCount,
      profile_present: profilePresent,
      enrichment_status: enrichmentStatus,
      enrichment_error: row.enrichment_error ?? null,
      enrichment_version: asNumber(row.enrichment_version),
      search_document_present: Boolean(row.search_product_id),
      embedding_present: Boolean(row.embedding_model),
      index_version:
        row.index_version === null || row.index_version === undefined
          ? null
          : asNumber(row.index_version),
      missing_spec_fields: missingSpecFields,
      issues,
      use_case_tags: tags,
      updated_at: row.profile_updated_at
        ? new Date(row.profile_updated_at).toISOString()
        : null,
    };
  });

  const summary = {
    total_products: items.length,
    missing_profile: items.filter((item) => item.issues.includes("missing_profile")).length,
    missing_specs: items.filter((item) => item.issues.includes("missing_specs")).length,
    missing_images: items.filter((item) => item.issues.includes("missing_images")).length,
    untagged: items.filter((item) => item.issues.includes("untagged")).length,
    missing_summary: items.filter((item) => item.issues.includes("missing_summary")).length,
    enrichment_failed: items.filter((item) => item.issues.includes("enrichment_failed")).length,
    enrichment_stale: items.filter((item) => item.issues.includes("enrichment_stale")).length,
    products_with_issues: items.filter(
      (item) => item.issues.some((issue) => issue !== "enrichment_stale")
    ).length,
  };

  const issueAlias: Record<string, string> = {
    failed: "enrichment_failed",
    stale: "enrichment_stale",
    pending: "enrichment_stale",
    images: "missing_images",
    specs: "missing_specs",
    tags: "untagged",
    summary: "missing_summary",
    profile: "missing_profile",
  };
  const issueFilter = filters.issue
    ? issueAlias[filters.issue] ?? filters.issue
    : undefined;
  const query = filters.q?.trim().toLowerCase();
  let filtered = items;
  if (issueFilter && issueFilter !== "all") {
    filtered = filtered.filter((item) => item.issues.includes(issueFilter));
  }
  if (query) {
    filtered = filtered.filter(
      (item) =>
        item.handle.toLowerCase().includes(query) ||
        item.title.toLowerCase().includes(query)
    );
  }
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 50)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  return {
    generated_at: new Date().toISOString(),
    summary,
    count: filtered.length,
    limit,
    offset,
    products: filtered.slice(offset, offset + limit),
  };
}

// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------

export interface ImportJobRecord {
  id: string;
  file_object_key: string | null;
  status: string;
  total_rows: number;
  valid_rows: number;
  error_rows: number;
  report: Record<string, unknown> | null;
  created_by: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface ImportRowErrorRecord {
  id: string;
  import_job_id: string;
  row_number: number;
  sku: string | null;
  field: string | null;
  message: string;
  raw_row: unknown;
}

function serializeImportJob(row: any, includeCsv = false): ImportJobRecord {
  let report: Record<string, unknown> | null =
    row.report && typeof row.report === "object" && !Array.isArray(row.report)
      ? { ...(row.report as Record<string, unknown>) }
      : null;
  if (report && !includeCsv) {
    delete report.csv_text;
  }
  return {
    id: String(row.id),
    file_object_key: row.file_object_key ?? null,
    status: String(row.status),
    total_rows: asNumber(row.total_rows),
    valid_rows: asNumber(row.valid_rows),
    error_rows: asNumber(row.error_rows),
    report,
    created_by: row.created_by ?? null,
    finished_at: row.finished_at ? new Date(row.finished_at).toISOString() : null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
}

function serializeRowError(row: any): ImportRowErrorRecord {
  return {
    id: String(row.id),
    import_job_id: String(row.import_job_id),
    row_number: asNumber(row.row_number),
    sku: row.sku ?? null,
    field: row.field ?? null,
    message: String(row.message ?? ""),
    raw_row: row.raw_row ?? null,
  };
}

function allowedGradeCodes(container: MedusaContainer): Promise<string[]> {
  return listRefurbGrades(container).then((grades) => {
    const active = grades.filter((grade) => grade.is_active).map((grade) => grade.code);
    return active.length > 0 ? active : DEFAULT_GRADES.map((grade) => grade.code);
  });
}

function buildReportPayload(
  parse: CatalogImportParseResult,
  csvText: string
): Record<string, unknown> {
  const lines = formatImportReport(parse);
  return {
    headers: parse.headers,
    missing_columns: parse.missingColumns,
    total_rows: parse.totalRows,
    valid_rows: parse.validRows,
    error_rows: parse.errorRows,
    lines,
    row_results: parse.rows.map((row) => ({
      row_number: row.rowNumber,
      sku: row.sku,
      valid: row.valid,
      errors: row.errors,
      warnings: row.warnings,
    })),
    csv_text: csvText,
    generated_at: new Date().toISOString(),
  };
}

export async function createCatalogImportJob(
  container: MedusaContainer,
  input: { csvText: string; fileObjectKey?: string | null; actorUserId: string | null }
): Promise<{ job: ImportJobRecord; row_errors: ImportRowErrorRecord[] }> {
  const pg = getPg(container);
  const csvText = String(input.csvText ?? "");
  if (!csvText.trim()) {
    throw new CheckoutError("VALIDATION_ERROR", "CSV content is required.", {
      field: "csv_text",
    });
  }
  if (csvText.length > 512 * 1024) {
    throw new CheckoutError("VALIDATION_ERROR", "CSV file must be 512 KB or smaller.", {
      field: "csv_text",
    });
  }
  const allowedGrades = await allowedGradeCodes(container);
  const parse = parseCatalogImportCsv(csvText, { allowedGrades });
  const jobId = shortId("impjob");
  const report = buildReportPayload(parse, csvText);

  await pg.raw(
    `insert into "import_job"
       (id, file_object_key, status, total_rows, valid_rows, error_rows, report,
        created_by, created_at, updated_at)
     values (?, ?, ?, ?, ?, ?, ?::jsonb, ?, now(), now())`,
    [
      jobId,
      input.fileObjectKey ?? null,
      parse.missingColumns.length > 0 ? "failed" : "validated",
      parse.totalRows,
      parse.validRows,
      parse.errorRows,
      JSON.stringify(report),
      input.actorUserId,
    ]
  );

  const errorRecords: ImportRowErrorRecord[] = [];
  for (const row of parse.rows) {
    if (row.valid) continue;
    for (const error of row.errors) {
      const id = shortId("imperr");
      const rawRow = { value: error.value ?? null };
      await pg.raw(
        `insert into "import_row_error"
           (id, import_job_id, row_number, sku, field, message, raw_row, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?::jsonb, now(), now())`,
        [
          id,
          jobId,
          row.rowNumber,
          row.sku,
          error.field,
          error.message,
          JSON.stringify(rawRow),
        ]
      );
      errorRecords.push({
        id,
        import_job_id: jobId,
        row_number: row.rowNumber,
        sku: row.sku,
        field: error.field,
        message: error.message,
        raw_row: rawRow,
      });
    }
  }

  const jobRow = rowsOf<any>(
    await pg.raw(`select * from "import_job" where id = ? limit 1`, [jobId])
  )[0];
  return { job: serializeImportJob(jobRow), row_errors: errorRecords };
}

export async function listCatalogImports(
  container: MedusaContainer,
  filters: { limit?: number; offset?: number } = {}
): Promise<{ jobs: ImportJobRecord[]; count: number }> {
  const pg = getPg(container);
  const limit = Math.min(100, Math.max(1, Math.floor(Number(filters.limit) || 25)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  const rows = rowsOf<any>(
    await pg.raw(
      `select * from "import_job" where deleted_at is null
        order by created_at desc limit ? offset ?`,
      [limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "import_job" where deleted_at is null`)
  );
  return {
    jobs: rows.map((row) => serializeImportJob(row)),
    count: Number(countRows[0]?.count ?? 0),
  };
}

export async function getCatalogImport(
  container: MedusaContainer,
  jobId: string
): Promise<{ job: ImportJobRecord; row_errors: ImportRowErrorRecord[] } | null> {
  const pg = getPg(container);
  const rows = rowsOf<any>(
    await pg.raw(`select * from "import_job" where id = ? and deleted_at is null limit 1`, [jobId])
  );
  const row = rows[0];
  if (!row) return null;
  const errors = rowsOf<any>(
    await pg.raw(
      `select id, import_job_id, row_number, sku, field, message, raw_row
         from "import_row_error"
        where import_job_id = ? and deleted_at is null
        order by row_number asc, created_at asc`,
      [jobId]
    )
  );
  return { job: serializeImportJob(row), row_errors: errors.map(serializeRowError) };
}

function handleForRow(row: CatalogImportRowResult): string {
  return String(row.data?.sku ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function applyCatalogImport(
  container: MedusaContainer,
  jobId: string,
  actorUserId: string | null
): Promise<{
  job: ImportJobRecord;
  applied: {
    created: number;
    skipped: number;
    failed: number;
    created_product_ids: string[];
    skipped_skus: string[];
    errors: Array<{ row_number: number; sku: string | null; message: string }>;
  };
  already_applied: boolean;
}> {
  const pg = getPg(container);
  const rows = rowsOf<any>(
    await pg.raw(`select * from "import_job" where id = ? and deleted_at is null limit 1`, [jobId])
  );
  const row = rows[0];
  if (!row) throw new CheckoutError("NOT_FOUND", "Import job not found.");
  const report =
    row.report && typeof row.report === "object" && !Array.isArray(row.report)
      ? (row.report as Record<string, unknown>)
      : {};

  if (report.applied && typeof report.applied === "object") {
    return {
      job: serializeImportJob(row),
      applied: report.applied as any,
      already_applied: true,
    };
  }
  if (row.status === "failed") {
    throw new CheckoutError(
      "CONFLICT",
      "This import job has missing required columns and cannot be applied.",
      { reason: "import_invalid", missing_columns: report.missing_columns ?? [] }
    );
  }
  const csvText = typeof report.csv_text === "string" ? report.csv_text : "";
  if (!csvText) {
    throw new CheckoutError("CONFLICT", "The import job has no stored CSV content.", {
      reason: "import_csv_missing",
    });
  }

  const allowedGrades = await allowedGradeCodes(container);
  const parse = parseCatalogImportCsv(csvText, { allowedGrades });
  if (parse.missingColumns.length > 0) {
    throw new CheckoutError("CONFLICT", "The import file has missing required columns.", {
      reason: "import_invalid",
      missing_columns: parse.missingColumns,
    });
  }
  const validRows = parse.rows.filter(
    (entry): entry is CatalogImportRowResult & { data: CatalogImportRow } =>
      entry.valid && entry.data !== null
  );

  const applied = {
    created: 0,
    skipped: 0,
    failed: 0,
    created_product_ids: [] as string[],
    skipped_skus: [] as string[],
    errors: [] as Array<{ row_number: number; sku: string | null; message: string }>,
  };

  if (validRows.length > 0) {
    const productService: any = container.resolve(Modules.PRODUCT);
    const stockLocationService: any = container.resolve(Modules.STOCK_LOCATION);
    const salesChannelService: any = container.resolve(Modules.SALES_CHANNEL);
    const regionService: any = container.resolve(Modules.REGION);
    const fulfillmentService: any = container.resolve(Modules.FULFILLMENT);
    const refurb: any = container.resolve(REFURB_MODULE);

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
    if (!channel || !location || !region) {
      throw new CheckoutError(
        "UNPROCESSABLE",
        "Store setup is incomplete (sales channel, stock location or INR region missing).",
        { reason: "store_setup_missing" }
      );
    }
    const shippingProfileId = shippingProfiles.find((p: any) => p.type === "default")?.id;
    await ensureSalesChannelLinkedLocation(container, channel.id, location.id);

    const existingCollections: any[] = await productService.listProductCollections({});
    const collectionIds: Record<string, string> = {};
    for (const collection of existingCollections) {
      collectionIds[collection.handle] = collection.id;
    }

    const handles = validRows.map(handleForRow);
    const existingProducts: any[] = await productService.listProducts({ handle: handles });
    const existingHandles = new Set(existingProducts.map((product: any) => product.handle));
    const rowsToCreate = validRows.filter((entry) => !existingHandles.has(handleForRow(entry)));
    const skipped = validRows.filter((entry) => existingHandles.has(handleForRow(entry)));
    applied.skipped = skipped.length;
    applied.skipped_skus = skipped
      .map((entry) => entry.data?.sku ?? null)
      .filter((sku): sku is string => Boolean(sku));

    const writeProducts: CatalogWriteProduct[] = [];
    for (const entry of rowsToCreate) {
      try {
        const data = entry.data;
        const handle = handleForRow(entry);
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
          use_case_tags: data.use_case_tags as UseCase[],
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
              title: `Grade ${data.grade} — ${data.specs.ram_gb} GB / ${data.specs.storage_gb} GB ${data.specs.storage_type}`,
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
      } catch (error) {
        applied.failed += 1;
        applied.errors.push({
          row_number: entry.rowNumber,
          sku: entry.data?.sku ?? null,
          message: error instanceof Error ? error.message : String(error),
        });
      }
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
      })) as CatalogGrade[],
    };
    if (writeProducts.length > 0) {
      try {
        const created = await createCatalogProducts(writeContext, writeProducts);
        applied.created = created.length;
        applied.created_product_ids = created.map((product) => product.product_id);
        // Automatic enrichment trigger; failures remain visible in quality dashboard.
        for (const product of created) {
          try {
            await enrichProductById(container, product.product_id);
          } catch {
            // enrichment status records failure per product
          }
        }
      } catch (error) {
        applied.failed += writeProducts.length;
        applied.errors.push({
          row_number: 0,
          sku: null,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  const nextReport: Record<string, unknown> = {
    ...report,
    applied: {
      ...applied,
      applied_at: new Date().toISOString(),
      applied_by: actorUserId,
    },
  };
  const status = applied.failed > 0 ? "completed_with_errors" : "completed";
  const updated = rowsOf<any>(
    await pg.raw(
      `update "import_job"
          set status = ?, report = ?::jsonb, finished_at = now(), updated_at = now()
        where id = ?
        returning *`,
      [status, JSON.stringify(nextReport), jobId]
    )
  );
  return {
    job: serializeImportJob(updated[0]),
    applied,
    already_applied: false,
  };
}

// ---------------------------------------------------------------------------
// Catalog CSV export
// ---------------------------------------------------------------------------

function checklistToCsv(items: TestingChecklistItem[]): string {
  return (items ?? [])
    .map((item) => {
      const parts = [item.item, item.status ?? "Pass"];
      if (item.note) parts.push(item.note);
      return parts.join(":");
    })
    .join("|");
}

export async function exportCatalogCsv(container: MedusaContainer): Promise<string> {
  const catalog = await loadCatalog(container);
  const lines: string[] = [CATALOG_IMPORT_COLUMNS.join(",")];
  for (const product of catalog.products) {
    const specs = product.specs;
    for (const variant of product.variants) {
      const row: Record<string, string | number | null | undefined> = {
        sku: variant.sku,
        title: product.title,
        brand: product.brand,
        model: product.model,
        subtitle: product.subtitle,
        description: product.description,
        cpu_brand: specs.cpu_brand,
        cpu_family: specs.cpu_family,
        cpu_model: specs.cpu_model,
        ram_gb: specs.ram_gb,
        ram_type: specs.ram_type,
        storage_gb: specs.storage_gb,
        storage_type: specs.storage_type,
        gpu_type: specs.gpu_type,
        gpu_model: specs.gpu_model,
        vram_gb: specs.vram_gb ?? "",
        screen_size_in: specs.screen_size_in,
        resolution: specs.resolution,
        refresh_rate_hz: specs.refresh_rate_hz ?? "",
        weight_kg: specs.weight_kg,
        os: specs.os,
        ports: csvList(product.ports),
        use_case_tags: csvList(product.use_case_tags),
        grade: variant.grade_code,
        battery_health_pct: variant.battery_health_pct,
        warranty_months: variant.warranty_months,
        cosmetic_notes: variant.cosmetic_notes,
        accessories_included: csvList(variant.accessories_included),
        testing_checklist: checklistToCsv(product.testing_checklist),
        mrp_inr:
          variant.mrp_paise !== null && variant.mrp_paise !== undefined
            ? Math.round(variant.mrp_paise / 100)
            : Math.round(variant.price_paise / 100),
        price_inr: Math.round(variant.price_paise / 100),
        stock_qty: variant.stock_qty,
        badges: csvList(product.badges),
        image_url: product.images[0] ?? "",
        search_summary: product.search_summary,
      };
      lines.push(
        CATALOG_IMPORT_COLUMNS.map((column) => csvEscape(row[column] ?? "")).join(",")
      );
    }
  }
  return `${lines.join("\n")}\n`;
}
