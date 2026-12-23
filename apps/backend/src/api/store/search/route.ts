import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { requireInternalKey } from "../../../lib/internal-key";
import { runSearch } from "../../../lib/search-query";
import { createHash } from "node:crypto";

function list(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const raw = Array.isArray(value) ? value : [value];
  const items = raw
    .flatMap((entry) => String(entry).split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function single(value: unknown): string | undefined {
  const values = list(value);
  return values && values.length > 0 ? values[0] : undefined;
}

function numberValue(value: unknown): number | undefined {
  const raw = single(value);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function numberList(value: unknown): number[] | undefined {
  const values = list(value);
  if (!values) return undefined;
  const parsed = values.map(Number).filter((entry) => Number.isFinite(entry));
  return parsed.length > 0 ? parsed : undefined;
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  const raw = single(value);
  if (raw === undefined) return fallback;
  if (["false", "0", "no"].includes(raw.toLowerCase())) return false;
  if (["true", "1", "yes"].includes(raw.toLowerCase())) return true;
  return fallback;
}

/**
 * GET /store/search (internal)
 * Hybrid search (`SEARCH_SPEC.md`, `API_SPEC.md` §5.1). Requires
 * `x-klarone-internal-key`. Money is integer paise; only in-stock products are
 * returned by default.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  if (!requireInternalKey(req, res)) return;

  const query = req.query as Record<string, unknown>;
  const sessionSource = `${req.ip ?? ""}|${req.headers["user-agent"] ?? ""}|${new Date()
    .toISOString()
    .slice(0, 10)}`;
  const sessionHash = createHash("sha256").update(sessionSource).digest("hex").slice(0, 24);

  const result = await runSearch(req.scope, {
    q: single(query.q),
    brands: list(query.brand ?? query.brands),
    cpu_brand: list(query.cpu_brand),
    cpu_family: list(query.cpu_family),
    gpu_type: single(query.gpu_type) as "dedicated" | "integrated" | undefined,
    gpu_model_contains: single(query.gpu_model),
    storage_type: list(query.storage_type),
    os: list(query.os),
    ram_gb: numberList(query.ram_gb),
    storage_gb: numberList(query.storage_gb),
    grade: list(query.grade)?.map((value) => value.toUpperCase()),
    min_price_paise: numberValue(query.min_price_paise ?? query.price_min_paise),
    max_price_paise: numberValue(query.max_price_paise ?? query.price_max_paise),
    battery_min_pct: numberValue(query.battery_min_pct),
    battery_max_pct: numberValue(query.battery_max_pct),
    battery_health_band: list(query.battery_health),
    warranty_min_months: numberValue(query.warranty_min_months),
    screen_min_in: numberValue(query.screen_min_in),
    screen_max_in: numberValue(query.screen_max_in),
    screen_size_in: numberList(query.screen_size),
    weight_max_kg: numberValue(query.weight_max_kg),
    weight_min_kg: numberValue(query.weight_min_kg),
    use_cases: list(query.use_case ?? query.use_cases)?.map((value) => value.toLowerCase()),
    in_stock_only: booleanValue(query.in_stock_only, true),
    sort: single(query.sort) as any,
    facets: booleanValue(query.facets, true),
    limit: numberValue(query.limit) ?? 20,
    offset: numberValue(query.offset) ?? 0,
    session_hash: sessionHash,
  });

  res.status(200).json(result);
}
