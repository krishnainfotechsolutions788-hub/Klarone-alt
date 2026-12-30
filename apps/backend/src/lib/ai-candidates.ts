import type { MedusaContainer } from "@medusajs/framework/types";
import {
  DEFAULT_GRADES,
  EMPTY_AI_CONSTRAINTS,
  aiConstraintsSchema,
  formatInr,
  type AiCandidate,
  type AiCandidateFilters,
  type AiCandidatesResponse,
  type AiConstraints,
  type AiNoMatchReason,
  type AiRelaxationOption,
  type CatalogGrade,
  type CatalogProduct,
  type CatalogVariant,
} from "@klarone/shared";
import { loadCatalog } from "./catalog-reader";
import { deriveUseCaseTags } from "./search-enrichment";

export const AI_MAX_CANDIDATE_POOL = 20;

interface EnrichedProduct {
  product: CatalogProduct;
  tags: string[];
}

interface MatchedProduct {
  enriched: EnrichedProduct;
  variant: CatalogVariant;
}

function normalized(value: string | null | undefined): string {
  return String(value ?? "").trim().toLowerCase();
}

function enrichProducts(products: CatalogProduct[]): EnrichedProduct[] {
  return products
    .filter((product) => product.in_stock)
    .map((product) => ({
      product,
      tags: deriveUseCaseTags(product.specs, product.use_case_tags as string[]),
    }));
}

function variantSatisfies(variant: CatalogVariant, constraints: AiConstraints): boolean {
  if (!variant.in_stock || !variant.is_active) return false;
  if (
    constraints.budget_max_paise !== null &&
    variant.price_paise > constraints.budget_max_paise
  ) {
    return false;
  }
  if (
    constraints.budget_min_paise !== null &&
    variant.price_paise < constraints.budget_min_paise
  ) {
    return false;
  }
  if (
    constraints.battery_min_pct !== null &&
    variant.battery_health_pct < constraints.battery_min_pct
  ) {
    return false;
  }
  if (
    constraints.grades.length > 0 &&
    !constraints.grades.some((code) => normalized(code) === normalized(variant.grade_code))
  ) {
    return false;
  }
  if (
    constraints.warranty_min_months !== null &&
    variant.warranty_months < constraints.warranty_min_months
  ) {
    return false;
  }
  return true;
}

function productSatisfies(
  enriched: EnrichedProduct,
  constraints: AiConstraints
): boolean {
  const { product, tags } = enriched;
  const specs = product.specs;

  if (constraints.use_cases.length > 0) {
    const requested = constraints.use_cases.map((useCase) => normalized(useCase));
    if (!requested.some((useCase) => tags.includes(useCase))) return false;
  }
  if (constraints.ram_min_gb !== null && specs.ram_gb < constraints.ram_min_gb) {
    return false;
  }
  if (
    constraints.storage_min_gb !== null &&
    specs.storage_gb < constraints.storage_min_gb
  ) {
    return false;
  }
  if (
    constraints.gpu_type === "dedicated" ||
    constraints.gpu_required
  ) {
    if (specs.gpu_type !== "dedicated") return false;
  } else if (constraints.gpu_type === "integrated") {
    if (specs.gpu_type === "dedicated") return false;
  }
  if (constraints.brands.length > 0) {
    const brands = constraints.brands.map((brand) => normalized(brand));
    if (!brands.includes(normalized(product.brand))) return false;
  }
  if (
    constraints.weight_max_kg !== null &&
    !(specs.weight_kg > 0 && specs.weight_kg <= constraints.weight_max_kg)
  ) {
    return false;
  }
  if (
    constraints.screen_min_in !== null &&
    !(specs.screen_size_in >= constraints.screen_min_in)
  ) {
    return false;
  }
  if (
    constraints.screen_max_in !== null &&
    !(specs.screen_size_in <= constraints.screen_max_in)
  ) {
    return false;
  }
  if (constraints.os !== null) {
    if (!normalized(specs.os).includes(normalized(constraints.os))) return false;
  }
  return true;
}

/**
 * Applies all hard constraints (AND) and selects the best in-stock variant per
 * product: lowest price among variants satisfying grade/battery/warranty and
 * price constraints (tie: higher battery health).
 */
function matchProducts(
  products: EnrichedProduct[],
  constraints: AiConstraints,
  grades: CatalogGrade[]
): MatchedProduct[] {
  const gradeOrder = new Map(
    (grades.length > 0 ? grades : DEFAULT_GRADES).map((grade) => [grade.code, grade.display_order])
  );
  const matches: MatchedProduct[] = [];
  for (const enriched of products) {
    if (!productSatisfies(enriched, constraints)) continue;
    const eligible = enriched.product.variants.filter((variant) =>
      variantSatisfies(variant, constraints)
    );
    if (eligible.length === 0) continue;
    eligible.sort((a, b) => {
      if (a.price_paise !== b.price_paise) return a.price_paise - b.price_paise;
      if (a.battery_health_pct !== b.battery_health_pct) {
        return b.battery_health_pct - a.battery_health_pct;
      }
      const gradeDelta = (gradeOrder.get(a.grade_code) ?? 99) - (gradeOrder.get(b.grade_code) ?? 99);
      return gradeDelta;
    });
    matches.push({ enriched, variant: eligible[0] });
  }
  return matches;
}

// ---------------------------------------------------------------------------
// Deterministic scoring (`AI_SPEC.md` §6.2)
// ---------------------------------------------------------------------------

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function cpuTier(cpu: string): number {
  const text = normalized(cpu);
  if (/\b(?:i9|ryzen\s*9|ultra\s*9|m[1-4]\s*(?:max|pro)|m[1-4])\b/.test(text)) return 1;
  if (/\b(?:i7|ryzen\s*7|ultra\s*7)\b/.test(text)) return 0.9;
  if (/\b(?:i5|ryzen\s*5|ultra\s*5)\b/.test(text)) return 0.7;
  if (/\b(?:i3|ryzen\s*3|ultra\s*3)\b/.test(text)) return 0.45;
  if (/\b(?:celeron|pentium|athlon|snapdragon|n100|n200)\b/.test(text)) return 0.25;
  return 0.5;
}

function useCaseFit(enriched: EnrichedProduct, constraints: AiConstraints): number {
  if (constraints.use_cases.length === 0) return 0.5;
  const requested = constraints.use_cases.map((useCase) => normalized(useCase));
  const matched = requested.filter((useCase) => enriched.tags.includes(useCase)).length;
  if (matched === 0) return 0;
  return matched === requested.length ? 1 : 0.75;
}

function specHeadroom(
  enriched: EnrichedProduct,
  variant: CatalogVariant,
  constraints: AiConstraints
): number {
  const specs = enriched.product.specs;
  const useCases = constraints.use_cases.map((useCase) => normalized(useCase));
  const gamingOrCreator = useCases.some((useCase) => useCase === "gaming" || useCase === "creator");
  const coding = useCases.includes("coding");
  const targetRam = Math.max(
    constraints.ram_min_gb ?? 0,
    gamingOrCreator ? 16 : coding ? 16 : 8
  );
  const targetStorage = Math.max(
    constraints.storage_min_gb ?? 0,
    gamingOrCreator ? 512 : 512
  );
  const ramScore = clamp01(specs.ram_gb / Math.max(8, targetRam));
  const storageScore = clamp01(specs.storage_gb / Math.max(256, targetStorage));
  const cpuScore = cpuTier(`${specs.cpu_family} ${specs.cpu_model}`);
  let gpuScore = 0.4;
  if (specs.gpu_type === "dedicated") {
    gpuScore = gamingOrCreator ? 1 : 0.85;
    const vram = specs.vram_gb ?? 0;
    if (gamingOrCreator && vram > 0) gpuScore = clamp01(0.75 + Math.min(vram, 8) / 32);
  } else if (gamingOrCreator) {
    gpuScore = 0;
  }
  const batteryBonus = variant.battery_health_pct >= 90 ? 0.04 : 0;
  const total = ramScore * 0.36 + storageScore * 0.24 + cpuScore * 0.22 + gpuScore * 0.18 + batteryBonus;
  return clamp01(total);
}

function priceFit(
  pricePaise: number,
  constraints: AiConstraints,
  allPrices: number[]
): number {
  const max = constraints.budget_max_paise;
  const min = constraints.budget_min_paise;
  if (max !== null) {
    const ratio = max > 0 ? pricePaise / max : 0;
    let score = clamp01(0.35 + 0.65 * (1 - ratio));
    if (min !== null && max > min) {
      const midpoint = (min + max) / 2;
      const half = (max - min) / 2;
      const centerDistance = Math.abs(pricePaise - midpoint) / half;
      score = clamp01(score * 0.7 + (1 - centerDistance) * 0.3);
    }
    return score;
  }
  if (allPrices.length <= 1) return 0.5;
  const cheapest = Math.min(...allPrices);
  const highest = Math.max(...allPrices);
  if (highest <= cheapest) return 0.5;
  const position = (pricePaise - cheapest) / (highest - cheapest);
  return clamp01(0.55 + 0.25 * (1 - position));
}

function batteryFit(batteryHealthPct: number): number {
  return clamp01((batteryHealthPct - 60) / 40);
}

function gradeWarrantyFit(
  variant: CatalogVariant,
  grades: CatalogGrade[]
): number {
  const gradeList = grades.length > 0 ? grades : DEFAULT_GRADES;
  const maxOrder = Math.max(...gradeList.map((grade) => grade.display_order), 1);
  const found = gradeList.find((grade) => grade.code === variant.grade_code);
  const order = found?.display_order ?? maxOrder;
  const gradeScore = clamp01(1 - (order - 1) / Math.max(1, maxOrder));
  const warrantyScore = clamp01(variant.warranty_months / 12);
  return gradeScore * 0.6 + warrantyScore * 0.4;
}

function portabilityFit(
  enriched: EnrichedProduct,
  constraints: AiConstraints
): number {
  const weight = enriched.product.specs.weight_kg;
  if (!(weight > 0)) return 0.5;
  if (constraints.weight_max_kg !== null) {
    const max = constraints.weight_max_kg;
    const floor = Math.min(1.0, max);
    if (max <= floor) return 1;
    return clamp01(1 - (weight - floor) / (max - floor));
  }
  if (enriched.tags.includes("lightweight") || weight <= 1.6) return 0.85;
  return clamp01(1 - (weight - 1.0) / 1.5);
}

const MODEL_TOKEN_STOP_WORDS = new Set([
  "laptop",
  "laptops",
  "notebook",
  "computer",
  "computers",
  "gaming",
  "office",
  "work",
  "student",
  "college",
  "school",
  "business",
  "creator",
  "coding",
  "photo",
  "video",
  "editing",
  "editing",
  "mostly",
  "desk",
  "daily",
  "travel",
  "full",
  "day",
  "battery",
  "lightweight",
  "light",
  "weight",
  "windows",
  "macos",
  "linux",
  "chromeos",
  "refurbished",
  "like",
  "new",
  "best",
  "good",
  "need",
  "want",
  "under",
  "below",
  "above",
  "over",
  "around",
  "about",
  "budget",
  "only",
  "with",
  "and",
  "for",
  "the",
  "max",
  "min",
  "gb",
  "tb",
  "ram",
  "ssd",
  "hdd",
  "gpu",
  "graphics",
  "dedicated",
  "integrated",
  "processor",
  "intel",
  "amd",
  "ryzen",
  "core",
  "gen",
  "generation",
  "series",
  "chahiye",
  "liye",
  "tak",
  "mein",
  "sirf",
  "hai",
  "rs",
  "inr",
]);

function distinctiveModelTokens(value: string | null | undefined): string[] {
  const raw = normalized(value).replace(/[^a-z0-9]+/g, " ");
  const tokens: string[] = [];
  for (const token of raw.split(" ")) {
    if (token.length < 2) continue;
    if (MODEL_TOKEN_STOP_WORDS.has(token)) continue;
    if (/^\d+$/.test(token)) {
      // Skip screen sizes (13/14/15/16/17), short numbers and years; keep
      // real model numbers such as 5420 or 9310.
      const numeric = Number(token);
      if (token.length < 4) continue;
      if (numeric >= 2000 && numeric <= 2035) continue;
    }
    if (!tokens.includes(token)) tokens.push(token);
  }
  return tokens;
}

function modelMatchBonus(product: CatalogProduct, queryTokens: Set<string>): number {
  if (queryTokens.size === 0) return 0;
  const tokens = distinctiveModelTokens(`${product.model} ${product.title}`);
  if (tokens.length === 0) return 0;
  const matched = tokens.filter((token) => queryTokens.has(token));
  if (matched.length === 0) return 0;
  // A shopper naming a specific model ("MacBook Air M1", "Dell Latitude
  // 5420", "HP Victus 15") should see it near the top of the candidate pool.
  if (matched.length >= 3) return 0.42;
  if (matched.length === 2) return 0.36;
  return tokens.length <= 3 ? 0.24 : 0.08;
}

function scoreCandidate(
  matched: MatchedProduct,
  constraints: AiConstraints,
  grades: CatalogGrade[],
  allPrices: number[],
  queryTokens: Set<string>
): number {
  const { enriched, variant } = matched;
  const preferredBrands = (constraints.preferred_brands ?? []).map((brand) => normalized(brand));
  const preferredBonus =
    preferredBrands.length > 0 && preferredBrands.includes(normalized(enriched.product.brand))
      ? 0.06
      : 0;
  const score =
    useCaseFit(enriched, constraints) * 0.3 +
    specHeadroom(enriched, variant, constraints) * 0.25 +
    priceFit(variant.price_paise, constraints, allPrices) * 0.2 +
    batteryFit(variant.battery_health_pct) * 0.1 +
    gradeWarrantyFit(variant, grades) * 0.1 +
    portabilityFit(enriched, constraints) * 0.05 +
    preferredBonus +
    modelMatchBonus(enriched.product, queryTokens);
  return Math.round(clamp01(score) * 10000) / 10000;
}

function toCandidate(matched: MatchedProduct, score: number, rank: number): AiCandidate {
  const { enriched, variant } = matched;
  const { product } = enriched;
  const specs = product.specs;
  const cpu = `${specs.cpu_family ?? ""} ${specs.cpu_model ?? ""}`.trim() || "Processor";
  const gpu =
    specs.gpu_type === "dedicated"
      ? specs.gpu_model || "Dedicated graphics"
      : specs.gpu_model || "Integrated graphics";
  return {
    product_id: product.id,
    variant_id: variant.id,
    handle: product.handle,
    title: product.title,
    brand: product.brand,
    model: product.model,
    price_paise: variant.price_paise,
    mrp_paise: variant.mrp_paise ?? product.mrp_paise ?? null,
    grade: variant.grade_code,
    battery_health_pct: variant.battery_health_pct,
    warranty_months: variant.warranty_months,
    in_stock: true,
    use_case_tags: enriched.tags,
    search_summary: product.search_summary,
    image_url: product.thumbnail || product.images?.[0] || "",
    specs: {
      cpu,
      ram_gb: specs.ram_gb,
      storage_gb: specs.storage_gb,
      gpu,
      gpu_type: specs.gpu_type,
      screen_in: specs.screen_size_in,
      weight_kg: specs.weight_kg,
      os: specs.os,
    },
    score,
    rank,
  };
}

function rankMatches(
  matches: MatchedProduct[],
  constraints: AiConstraints,
  grades: CatalogGrade[],
  limit: number,
  queryText?: string
): { all: AiCandidate[]; totalMatching: number } {
  const prices = matches.map((match) => match.variant.price_paise);
  const gradeList = grades.length > 0 ? grades : DEFAULT_GRADES;
  const gradeOrder = new Map(gradeList.map((grade) => [grade.code, grade.display_order]));
  const queryTokens = new Set(distinctiveModelTokens(queryText ?? ""));
  const scored = matches.map((match) => ({
    match,
    score: scoreCandidate(match, constraints, gradeList, prices, queryTokens),
  }));
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.match.variant.battery_health_pct !== a.match.variant.battery_health_pct) {
      return b.match.variant.battery_health_pct - a.match.variant.battery_health_pct;
    }
    const gradeDelta =
      (gradeOrder.get(a.match.variant.grade_code) ?? 99) -
      (gradeOrder.get(b.match.variant.grade_code) ?? 99);
    if (gradeDelta !== 0) return gradeDelta;
    if (a.match.variant.price_paise !== b.match.variant.price_paise) {
      return a.match.variant.price_paise - b.match.variant.price_paise;
    }
    const aCreated = a.match.enriched.product.created_at
      ? Date.parse(a.match.enriched.product.created_at)
      : 0;
    const bCreated = b.match.enriched.product.created_at
      ? Date.parse(b.match.enriched.product.created_at)
      : 0;
    if (bCreated !== aCreated) return bCreated - aCreated;
    return a.match.enriched.product.title.localeCompare(b.match.enriched.product.title);
  });
  const cap = Math.max(1, Math.min(limit, AI_MAX_CANDIDATE_POOL));
  const all = scored
    .slice(0, AI_MAX_CANDIDATE_POOL)
    .map((entry, index) => toCandidate(entry.match, entry.score, index + 1));
  return { all: all.slice(0, cap), totalMatching: scored.length };
}

// ---------------------------------------------------------------------------
// filters_applied + no-match relaxations (`AI_SPEC.md` §6.3)
// ---------------------------------------------------------------------------

export function buildFiltersApplied(constraints: AiConstraints): AiCandidateFilters {
  const filters: AiCandidateFilters = { in_stock: true };
  if (constraints.budget_max_paise !== null) filters.budget_max_paise = constraints.budget_max_paise;
  if (constraints.budget_min_paise !== null) filters.budget_min_paise = constraints.budget_min_paise;
  if (constraints.use_cases.length > 0) filters.use_cases = [...constraints.use_cases];
  if (constraints.ram_min_gb !== null) filters.ram_min_gb = constraints.ram_min_gb;
  if (constraints.storage_min_gb !== null) filters.storage_min_gb = constraints.storage_min_gb;
  if (constraints.gpu_required || constraints.gpu_type !== null) {
    filters.gpu_required = constraints.gpu_required;
    if (constraints.gpu_type !== null) filters.gpu_type = constraints.gpu_type;
  }
  if (constraints.brands.length > 0) filters.brands = [...constraints.brands];
  if ((constraints.preferred_brands ?? []).length > 0) {
    filters.preferred_brands = [...(constraints.preferred_brands ?? [])];
  }
  if (constraints.weight_max_kg !== null) filters.weight_max_kg = constraints.weight_max_kg;
  if (constraints.battery_min_pct !== null) filters.battery_min_pct = constraints.battery_min_pct;
  if (constraints.grades.length > 0) filters.grades = [...constraints.grades];
  if (constraints.warranty_min_months !== null) {
    filters.warranty_min_months = constraints.warranty_min_months;
  }
  if (constraints.screen_min_in !== null) filters.screen_min_in = constraints.screen_min_in;
  if (constraints.screen_max_in !== null) filters.screen_max_in = constraints.screen_max_in;
  if (constraints.os !== null) filters.os = constraints.os;
  return filters;
}

type HardKey =
  | "budget_max_paise"
  | "budget_min_paise"
  | "use_cases"
  | "ram_min_gb"
  | "storage_min_gb"
  | "gpu_required"
  | "brands"
  | "weight_max_kg"
  | "battery_min_pct"
  | "grades"
  | "warranty_min_months"
  | "screen_min_in"
  | "screen_max_in"
  | "os";

const HARD_KEY_ORDER: HardKey[] = [
  "budget_max_paise",
  "budget_min_paise",
  "use_cases",
  "ram_min_gb",
  "storage_min_gb",
  "gpu_required",
  "brands",
  "weight_max_kg",
  "battery_min_pct",
  "grades",
  "warranty_min_months",
  "screen_min_in",
  "screen_max_in",
  "os",
];

function hasActiveKey(constraints: AiConstraints, key: HardKey): boolean {
  switch (key) {
    case "budget_max_paise":
      return constraints.budget_max_paise !== null;
    case "budget_min_paise":
      return constraints.budget_min_paise !== null;
    case "use_cases":
      return constraints.use_cases.length > 0;
    case "ram_min_gb":
      return constraints.ram_min_gb !== null;
    case "storage_min_gb":
      return constraints.storage_min_gb !== null;
    case "gpu_required":
      return constraints.gpu_required || constraints.gpu_type !== null;
    case "brands":
      return constraints.brands.length > 0;
    case "weight_max_kg":
      return constraints.weight_max_kg !== null;
    case "battery_min_pct":
      return constraints.battery_min_pct !== null;
    case "grades":
      return constraints.grades.length > 0;
    case "warranty_min_months":
      return constraints.warranty_min_months !== null;
    case "screen_min_in":
      return constraints.screen_min_in !== null;
    case "screen_max_in":
      return constraints.screen_max_in !== null;
    case "os":
      return constraints.os !== null;
  }
}

function removeConstraintKey(constraints: AiConstraints, key: HardKey): AiConstraints {
  const next: AiConstraints = { ...constraints };
  switch (key) {
    case "budget_max_paise":
      next.budget_max_paise = null;
      break;
    case "budget_min_paise":
      next.budget_min_paise = null;
      break;
    case "use_cases":
      next.use_cases = [];
      break;
    case "ram_min_gb":
      next.ram_min_gb = null;
      break;
    case "storage_min_gb":
      next.storage_min_gb = null;
      break;
    case "gpu_required":
      next.gpu_required = false;
      next.gpu_type = null;
      break;
    case "brands":
      next.brands = [];
      break;
    case "weight_max_kg":
      next.weight_max_kg = null;
      break;
    case "battery_min_pct":
      next.battery_min_pct = null;
      break;
    case "grades":
      next.grades = [];
      break;
    case "warranty_min_months":
      next.warranty_min_months = null;
      break;
    case "screen_min_in":
      next.screen_min_in = null;
      break;
    case "screen_max_in":
      next.screen_max_in = null;
      break;
    case "os":
      next.os = null;
      break;
  }
  return next;
}

function roundUpTo500Rupees(pricePaise: number): number {
  const unit = 500 * 100;
  return Math.ceil(pricePaise / unit) * unit;
}

function buildNoMatchReason(
  products: EnrichedProduct[],
  constraints: AiConstraints,
  grades: CatalogGrade[]
): AiNoMatchReason {
  const activeKeys = HARD_KEY_ORDER.filter((key) => hasActiveKey(constraints, key));

  // Sensitivity: a constraint "failed" when removing it alone yields matches.
  let failed = activeKeys.filter((key) => {
    const relaxed = removeConstraintKey(constraints, key);
    return matchProducts(products, relaxed, grades).length > 0;
  });
  if (failed.length === 0 && activeKeys.length > 0) {
    // Multiple constraints conflict: greedily remove in relaxation order and
    // report the keys that had to go before anything matched.
    const removed: HardKey[] = [];
    let working = constraints;
    for (const key of [
      "budget_max_paise",
      "battery_min_pct",
      "grades",
      "ram_min_gb",
      "storage_min_gb",
      "gpu_required",
      "brands",
      "weight_max_kg",
      "warranty_min_months",
      "screen_min_in",
      "screen_max_in",
      "os",
      "use_cases",
      "budget_min_paise",
    ] as HardKey[]) {
      if (!hasActiveKey(working, key)) continue;
      removed.push(key);
      working = removeConstraintKey(working, key);
      if (matchProducts(products, working, grades).length > 0) break;
    }
    failed = removed;
  }

  const options: AiRelaxationOption[] = [];

  // 1. Raise budget to the cheapest match under all other constraints.
  if (constraints.budget_max_paise !== null) {
    const relaxed = removeConstraintKey(constraints, "budget_max_paise");
    const matches = matchProducts(products, relaxed, grades);
    if (matches.length > 0) {
      const cheapest = Math.min(...matches.map((match) => match.variant.price_paise));
      const newBudget = roundUpTo500Rupees(cheapest);
      options.push({
        id: "raise_budget",
        kind: "raise_budget",
        label: `Raise budget to ${formatInr(newBudget)}`,
        description: `The cheapest in-stock match under your other requirements is ${formatInr(cheapest)}.`,
        patch: { budget_max_paise: newBudget },
      });
    }
  }

  // 2. Relax battery / grade requirement to the nearest available option.
  if (constraints.battery_min_pct !== null && options.length < 3) {
    const relaxed = removeConstraintKey(constraints, "battery_min_pct");
    const matches = matchProducts(products, relaxed, grades);
    if (matches.length > 0) {
      const bestBattery = Math.max(
        ...matches.map((match) => match.variant.battery_health_pct)
      );
      const threshold = Math.min(constraints.battery_min_pct - 1, bestBattery);
      if (threshold >= 0) {
        const verified = matchProducts(
          products,
          { ...constraints, battery_min_pct: threshold },
          grades
        );
        if (verified.length > 0) {
          options.push({
            id: "relax_battery",
            kind: "relax_battery",
            label: `Allow battery health from ${threshold}%`,
            description: `Closest available battery health is ${bestBattery}%.`,
            patch: { battery_min_pct: threshold },
          });
        }
      }
    }
  }
  if (constraints.grades.length > 0 && options.length < 3) {
    const relaxed = removeConstraintKey(constraints, "grades");
    const matches = matchProducts(products, relaxed, grades);
    if (matches.length > 0) {
      const available = Array.from(
        new Set(matches.map((match) => match.variant.grade_code))
      ).sort();
      options.push({
        id: "relax_grade",
        kind: "relax_grade",
        label: `Include Grade ${available.join(" / ")} options`,
        description: "Looser condition grades can save money; check cosmetic notes on each product page.",
        patch: { grades: available },
      });
    }
  }

  // 3. Reduce RAM / storage minimum to the nearest available option.
  if (constraints.ram_min_gb !== null && options.length < 3) {
    const relaxed = removeConstraintKey(constraints, "ram_min_gb");
    const matches = matchProducts(products, relaxed, grades);
    if (matches.length > 0) {
      const nearest = Math.max(...matches.map((match) => match.enriched.product.specs.ram_gb));
      if (nearest < constraints.ram_min_gb) {
        const verified = matchProducts(products, { ...constraints, ram_min_gb: nearest }, grades);
        if (verified.length > 0) {
          options.push({
            id: "reduce_ram",
            kind: "reduce_ram",
            label: `Lower memory minimum to ${nearest} GB`,
            description: `The closest available configuration has ${nearest} GB RAM.`,
            patch: { ram_min_gb: nearest },
          });
        }
      }
    }
  }
  if (constraints.storage_min_gb !== null && options.length < 3) {
    const relaxed = removeConstraintKey(constraints, "storage_min_gb");
    const matches = matchProducts(products, relaxed, grades);
    if (matches.length > 0) {
      const nearest = Math.max(
        ...matches.map((match) => match.enriched.product.specs.storage_gb)
      );
      if (nearest < constraints.storage_min_gb) {
        const verified = matchProducts(
          products,
          { ...constraints, storage_min_gb: nearest },
          grades
        );
        if (verified.length > 0) {
          options.push({
            id: "reduce_storage",
            kind: "reduce_storage",
            label: `Lower storage minimum to ${nearest} GB`,
            description: `The closest available configuration has ${nearest} GB storage.`,
            patch: { storage_min_gb: nearest },
          });
        }
      }
    }
  }

  // 4. Drop dedicated GPU requirement (with warning).
  if ((constraints.gpu_required || constraints.gpu_type !== null) && options.length < 3) {
    const relaxed = removeConstraintKey(constraints, "gpu_required");
    if (matchProducts(products, relaxed, grades).length > 0) {
      options.push({
        id: "drop_gpu",
        kind: "drop_gpu",
        label: "Show options without dedicated graphics",
        description: "These laptops use integrated graphics.",
        patch: { gpu_required: false, gpu_type: null },
        warning: "Integrated graphics may be slower for gaming or video editing.",
      });
    }
  }

  // 5. Drop strict brand restriction.
  if (constraints.brands.length > 0 && options.length < 3) {
    const relaxed = removeConstraintKey(constraints, "brands");
    if (matchProducts(products, relaxed, grades).length > 0) {
      options.push({
        id: "drop_brand",
        kind: "drop_brand",
        label: "Show all brands",
        description: `Other brands can meet the rest of your requirements.`,
        patch: { brands: [] },
      });
    }
  }

  // 6. Closest matches (explicitly labelled as not meeting every requirement).
  if (options.length < 3 && products.length > 0) {
    const activeConstraints = activeKeys.length;
    const hasAnyMatchAfterFullRelax = activeConstraints > 0;
    if (hasAnyMatchAfterFullRelax) {
      options.push({
        id: "closest_matches",
        kind: "closest_matches",
        label: "Show closest matches",
        description: "See options that miss one or more of your requirements.",
        patch: null,
        warning: "Closest matches do not meet every requirement you stated.",
      });
    }
  }

  return {
    failed_constraints: failed,
    relaxation_options: options.slice(0, 3),
  };
}

export interface CandidateEngineOptions {
  limit?: number;
  /** Original shopper text, used only for deterministic exact-model boosting. */
  queryText?: string;
}

export async function runAiCandidates(
  container: MedusaContainer,
  rawConstraints: unknown,
  options: CandidateEngineOptions = {}
): Promise<AiCandidatesResponse> {
  const parsed = aiConstraintsSchema.safeParse({
    ...EMPTY_AI_CONSTRAINTS,
    ...(rawConstraints && typeof rawConstraints === "object" ? rawConstraints : {}),
  });
  const constraints: AiConstraints = parsed.success
    ? parsed.data
    : { ...EMPTY_AI_CONSTRAINTS };
  const limit = Math.max(
    1,
    Math.min(
      Number.isFinite(Number(options.limit)) ? Number(options.limit) : AI_MAX_CANDIDATE_POOL,
      AI_MAX_CANDIDATE_POOL
    )
  );
  const filters_applied = buildFiltersApplied(constraints);
  const catalog = await loadCatalog(container);
  const grades = catalog.grades.length > 0 ? catalog.grades : DEFAULT_GRADES;
  const products = enrichProducts(catalog.products);
  const matches = matchProducts(products, constraints, grades);

  if (matches.length === 0) {
    return {
      candidates: [],
      count: 0,
      filters_applied,
      total_matching: 0,
      relaxed_constraints: [],
      no_match_reason: buildNoMatchReason(products, constraints, grades),
    };
  }

  const { all, totalMatching } = rankMatches(
    matches,
    constraints,
    grades,
    limit,
    options.queryText
  );
  return {
    candidates: all,
    count: all.length,
    filters_applied,
    total_matching: totalMatching,
    relaxed_constraints: [],
    no_match_reason: null,
  };
}
