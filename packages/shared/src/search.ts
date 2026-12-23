/**
 * Shared search contracts + deterministic query understanding
 * (`SEARCH_SPEC.md` §3–§6, §8, `API_SPEC.md` §5.1).
 *
 * No runtime LLM dependency: normalization, unit parsing, synonyms, Hinglish
 * lexicon and plain-language → constraint mapping all run as pure functions so
 * the backend API, storefront, and eval runner agree on behaviour.
 */

export const SEARCH_SORTS = [
  "relevance",
  "price_asc",
  "price_desc",
  "newest",
  "battery_desc",
] as const;

export type SearchSort = (typeof SEARCH_SORTS)[number];

export const SEARCH_SORT_OPTIONS: { value: SearchSort; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
  { value: "newest", label: "Newest arrivals" },
  { value: "battery_desc", label: "Battery health: high to low" },
];

/** Use-case tags in the search index (OD-S03 provisional taxonomy). */
export const SEARCH_USE_CASES = [
  "gaming",
  "student",
  "business",
  "creator",
  "lightweight",
  "coding",
] as const;

export type SearchUseCase = (typeof SEARCH_USE_CASES)[number];

export const POPULAR_SEARCHES = [
  "gaming laptop",
  "student laptop under 30000",
  "lightweight laptop",
  "Dell Latitude 5420",
  "coding laptop 16GB",
] as const;

export interface SearchSynonymRow {
  term: string;
  synonyms: string[];
}

/**
 * Editable seed synonyms (`SEARCH_SPEC.md` §8). Stored in `search_synonym`
 * and loaded at query time; admin edits apply to new queries immediately.
 */
export const SEED_SEARCH_SYNONYMS: SearchSynonymRow[] = [
  { term: "gaming", synonyms: ["gaming", "games", "game", "dgpu", "dedicated gpu", "rtx", "gtx"] },
  { term: "coding", synonyms: ["coding", "programming", "development", "developer", "developers", "code"] },
  { term: "editing", synonyms: ["editing", "video editing", "photo editing", "creator", "design", "animation"] },
  { term: "office", synonyms: ["office", "business", "excel", "tally", "accounting", "ca articleship", "articleship"] },
  { term: "student", synonyms: ["student", "college", "study", "school", "padhai", "university"] },
  { term: "light", synonyms: ["light", "lightweight", "portable", "travel", "thin", "halka"] },
  { term: "cheap", synonyms: ["cheap", "budget", "affordable", "sasta", "sasti", "saste"] },
  { term: "hp", synonyms: ["hp", "hewlett-packard", "hewlett packard"] },
  { term: "ssd", synonyms: ["ssd", "nvme", "solid state"] },
  { term: "ram", synonyms: ["ram", "memory"] },
  { term: "gpu", synonyms: ["gpu", "graphics", "graphic"] },
  { term: "cpu", synonyms: ["cpu", "processor"] },
  { term: "screen", synonyms: ["screen", "display"] },
];

/** Brand aliases resolved before text matching. */
export const BRAND_ALIASES: Record<string, string> = {
  dell: "Dell",
  hp: "HP",
  "hewlett-packard": "HP",
  "hewlett packard": "HP",
  lenovo: "Lenovo",
  acer: "Acer",
  asus: "ASUS",
  msi: "MSI",
  apple: "Apple",
  macbook: "Apple",
  macbooks: "Apple",
  mac: "Apple",
};

export const KNOWN_BRANDS = ["Dell", "HP", "Lenovo", "Acer", "ASUS", "MSI", "Apple"] as const;

/** Hinglish → English normalisation applied before parsing (`OD-S04`). */
const HINGLISH_PHRASES: [RegExp, string][] = [
  [/\bke\s+liye\b/g, " for "],
  [/\bke\s+andar\b/g, " under "],
  [/\bse\s+kam\b/g, " under "],
  [/\bse\s+zyada\b/g, " above "],
  [/\bkitne\s+ka\b/g, " budget "],
  [/\bsasta\b|\bsasti\b|\bsaste\b/g, " cheap "],
  [/\bhalka\b|\bhalki\b|\bhalke\b/g, " light "],
  [/\bpadhai\b|\bpadhai\s+ke\s+liye\b/g, " study "],
  [/\bkaam\b|\bkaam\s+ke\s+liye\b/g, " office "],
  [/\bkhel\b|\bkhelne\b/g, " gaming "],
  [/\bchahiye\b|\bchaiye\b/g, " "],
  [/\bacha\b|\baccha\b|\bअच्छा\b/g, " good "],
  [/\bvideo\s+edit(?:ing)?\b/g, " video editing "],
  [/\bphoto\s+edit(?:ing)?\b/g, " photo editing "],
];

const USE_CASE_TERMS: { useCase: SearchUseCase; phrases: string[] }[] = [
  { useCase: "gaming", phrases: ["gaming", "games", "game", "gamer", "esports"] },
  { useCase: "student", phrases: ["student", "college", "study", "school", "padhai", "university", "assignments"] },
  {
    useCase: "business",
    phrases: ["business", "office", "excel", "tally", "accounting", "ca articleship", "articleship", "corporate"],
  },
  {
    useCase: "creator",
    phrases: ["creator", "editing", "video editing", "photo editing", "design", "animation", "photoshop", "premiere"],
  },
  {
    useCase: "coding",
    phrases: ["coding", "programming", "development", "developer", "developers", "code", "python", "web development"],
  },
];

const SOFT_TERMS = {
  cheap: ["cheap", "budget", "affordable", "sasta", "sasti", "saste", "low price", "inexpensive"],
  light: ["light", "lightweight", "portable", "travel", "thin", "halka", "carry daily", "easy to carry"],
  battery: ["battery", "long battery", "full day", "good battery", "battery life"],
  best: ["best", "top", "recommended", "good"],
  newest: ["new", "newest", "latest"],
};

const GENERIC_WORDS = new Set([
  "laptop",
  "laptops",
  "notebook",
  "notebooks",
  "computer",
  "computers",
  "pc",
  "pcs",
  "refurbished",
  "refurb",
  "used",
  "second",
  "hand",
  "for",
  "with",
  "and",
  "or",
  "the",
  "a",
  "an",
  "of",
  "in",
  "on",
  "at",
  "to",
  "is",
  "are",
  "me",
  "my",
  "i",
  "we",
  "need",
  "want",
  "please",
  "show",
  "find",
  "buy",
  "options",
  "option",
  "under",
  "below",
  "within",
  "less",
  "than",
  "upto",
  "up",
  "max",
  "maximum",
  "above",
  "over",
  "more",
  "rs",
  "inr",
  "price",
  "around",
  "approx",
  "approx.",
  "budget",
  "chahiye",
  "chaiye",
  "liye",
  "ke",
  "mein",
  "se",
  "kam",
  "tak",
  "andar",
  "ka",
  "ki",
  "sahi",
  "wala",
  "wali",
  "only",
  "best",
  "top",
  "good",
  "nice",
  "recommended",
  "new",
  "newest",
  "latest",
  "video",
  "editing",
  "photo",
  "design",
  "creator",
  "coding",
  "programming",
  "development",
  "developer",
  "developers",
  "code",
  "student",
  "college",
  "study",
  "school",
  "gaming",
  "games",
  "game",
  "gamer",
  "esports",
  "business",
  "office",
  "excel",
  "tally",
  "accounting",
  "articleship",
  "light",
  "lightweight",
  "portable",
  "travel",
  "thin",
  "halka",
  "cheap",
  "affordable",
  "sasta",
  "sasti",
  "saste",
  "battery",
  "warranty",
  "grade",
  "inch",
  "inches",
  "gb",
  "tb",
  "ram",
  "ssd",
  "hdd",
  "emmc",
  "storage",
  "memory",
]);

export interface SearchQueryFilters {
  brands?: string[];
  cpu_brand?: string[];
  cpu_family?: string[];
  gpu_type?: "dedicated" | "integrated";
  gpu_model_contains?: string;
  storage_type?: string[];
  os?: string[];
  ram_gb?: number[];
  storage_gb?: number[];
  ram_min_gb?: number;
  storage_min_gb?: number;
  min_price_paise?: number;
  max_price_paise?: number;
  battery_min_pct?: number;
  battery_max_pct?: number;
  battery_health_band?: string[];
  warranty_min_months?: number;
  screen_min_in?: number;
  screen_max_in?: number;
  screen_size_in?: number[];
  weight_max_kg?: number;
  weight_min_kg?: number;
  portability?: string[];
  budget_band?: string[];
  grade?: string[];
  use_cases?: string[];
  in_stock_only?: boolean;
}

export interface SearchQueryIntents {
  cheap: boolean;
  light: boolean;
  battery: boolean;
  best: boolean;
  newest: boolean;
}

export interface SearchConstraintLabel {
  key: string;
  label: string;
}

export interface ParsedSearchQuery {
  raw: string;
  /** Lowercase, trimmed, punctuation-normalised query used for logging + trigram. */
  normalized: string;
  /** Hinglish-normalised text used for parsing + tokenisation. */
  parse_text: string;
  filters: SearchQueryFilters;
  intents: SearchQueryIntents;
  /** Meaningful free-text tokens left after constraints are removed. */
  free_tokens: string[];
  /** Original free tokens for trigram fuzzy matching. */
  trigram_tokens: string[];
  /** Synonym-expanded OR groups used to build the tsquery. */
  keyword_groups: string[][];
  constraints: SearchConstraintLabel[];
}

export function normalizeSearchQuery(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[₹]/g, " rs ")
    .replace(/(\d+(?:\.\d+)?)\s*(?:"|″|”|'')/g, "$1 inch ")
    .replace(/[“”"'`]/g, " ")
    .replace(/[^\p{L}\p{N}\s.,\-+%/]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function applyHinglish(text: string): string {
  let out = text;
  for (const [pattern, replacement] of HINGLISH_PHRASES) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, " ").trim();
}

function tokenize(text: string): string[] {
  return text
    .split(/[\s,/+%]+/)
    .map((token) => token.replace(/^[-.]+|[-.]+$/g, ""))
    .filter(Boolean);
}

function parseAmount(raw: string, suffix?: string): number | null {
  const numeric = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const unit = (suffix ?? "").toLowerCase();
  let rupees = numeric;
  if (unit.startsWith("k")) rupees = numeric * 1000;
  else if (unit.startsWith("lakh") || unit.startsWith("lac")) rupees = numeric * 100000;
  if (rupees < 1000) return null;
  return Math.round(rupees * 100);
}

function toPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

function screenRange(target: number): { min: number; max: number } {
  if (target <= 13.5) return { min: Math.max(11, target - 0.7), max: 13.9 };
  if (target <= 14.2) return { min: 13.5, max: 14.6 };
  if (target <= 15.1) return { min: 15.0, max: 16.0 };
  if (target <= 16.1) return { min: 15.6, max: 16.5 };
  return { min: Math.max(11, target - 0.5), max: target + 0.5 };
}

function wordsOf(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean);
}

/** Builds synonym OR groups for free-text tokens from DB/seed synonym rows. */
export function expandKeywordGroups(
  tokens: string[],
  synonymRows: SearchSynonymRow[] = SEED_SEARCH_SYNONYMS
): string[][] {
  const groups: string[][] = [];
  const seen = new Set<string>();
  const rows = [...synonymRows, ...SEED_SEARCH_SYNONYMS];

  for (const token of tokens) {
    let matchedGroup: string[] | null = null;
    for (const row of rows) {
      const members = Array.from(
        new Set([row.term, ...row.synonyms].flatMap((value) => wordsOf(value)))
      ).filter((word) => word.length > 1 || /^[0-9]+$/.test(word));
      if (members.includes(token)) {
        matchedGroup = members;
        break;
      }
    }
    const group = matchedGroup && matchedGroup.length > 0 ? matchedGroup : [token];
    const key = [...group].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    groups.push(group.slice(0, 14));
  }
  return groups;
}

/**
 * Deterministically parses a search query into hard filters, soft boosts and
 * free-text tokens (`SEARCH_SPEC.md` §5.1–5.2). Explicit numbers, brands,
 * specs and use-case words become hard filters; vague terms (light, cheap,
 * good battery, best) become boosts only.
 */
export function parseSearchQuery(
  input: string,
  synonymRows: SearchSynonymRow[] = SEED_SEARCH_SYNONYMS
): ParsedSearchQuery {
  const raw = String(input ?? "").trim();
  const normalized = normalizeSearchQuery(raw);
  let text = applyHinglish(normalized);
  const filters: SearchQueryFilters = {};
  const intents: SearchQueryIntents = {
    cheap: false,
    light: false,
    battery: false,
    best: false,
    newest: false,
  };
  const constraints: SearchConstraintLabel[] = [];

  const addUseCase = (useCase: SearchUseCase, label: string) => {
    const current = filters.use_cases ?? [];
    if (!current.includes(useCase)) {
      filters.use_cases = [...current, useCase];
      constraints.push({ key: `use_case:${useCase}`, label: `use case "${label}"` });
    }
  };

  const consume = (pattern: RegExp, replacement = " ") => {
    text = text.replace(pattern, replacement);
  };

  // --- Budget phrases (before unit parsing) ---
  const maxBudgetPatterns: RegExp[] = [
    /(?:under|below|within|less than|upto|up to|max|maximum|budget(?: of)?|around|approx\.?)\s*(?:rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(?:\s*(k|lakhs?|lacs?)(?![a-z]))?/g,
    /(?:rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(?:\s*(k|lakhs?|lacs?)(?![a-z]))?\s*(?:budget|max|maximum)/g,
  ];
  for (const pattern of maxBudgetPatterns) {
    text = text.replace(pattern, (match, amount, suffix) => {
      const paise = parseAmount(String(amount), suffix);
      if (paise === null) return match;
      if (filters.max_price_paise === undefined || paise < filters.max_price_paise) {
        filters.max_price_paise = paise;
      }
      return " ";
    });
  }
  if (filters.max_price_paise !== undefined) {
    const rupees = Math.round(filters.max_price_paise / 100);
    constraints.push({ key: "max_price", label: `under ₹${rupees.toLocaleString("en-IN")}` });
  }

  text = text.replace(
    /(?:above|over|more than|min|minimum|starting at)\s*(?:rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)(?:\s*(k|lakhs?|lacs?)(?![a-z]))?/g,
    (match, amount, suffix) => {
      const paise = parseAmount(String(amount), suffix);
      if (paise === null) return match;
      filters.min_price_paise = paise;
      return " ";
    }
  );
  if (filters.min_price_paise !== undefined) {
    const rupees = Math.round(filters.min_price_paise / 100);
    constraints.push({ key: "min_price", label: `above ₹${rupees.toLocaleString("en-IN")}` });
  }

  // --- Weight (explicit number → hard filter) ---
  text = text.replace(
    /(?:under|below|less than|max|maximum|≤|<)?\s*(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilogram)\b/g,
    (match, kg) => {
      const value = Number(kg);
      if (!Number.isFinite(value) || value < 0.5 || value > 6) return match;
      filters.weight_max_kg = value;
      return " ";
    }
  );
  if (filters.weight_max_kg !== undefined) {
    constraints.push({ key: "weight_max", label: `under ${filters.weight_max_kg} kg` });
  }

  // --- Screen size ---
  text = text.replace(
    /(\d+(?:\.\d+)?)\s*(?:inch|inches|in\b|"|″|''|”)/g,
    (match, size) => {
      const value = Number(size);
      if (!Number.isFinite(value) || value < 10 || value > 20) return match;
      const range = screenRange(value);
      filters.screen_min_in = range.min;
      filters.screen_max_in = range.max;
      return " ";
    }
  );
  if (filters.screen_min_in !== undefined) {
    constraints.push({ key: "screen", label: `${filters.screen_min_in}–${filters.screen_max_in} inch` });
  }

  // --- Storage with explicit type / TB ---
  text = text.replace(/(\d+)\s*tb\b/g, (match, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value <= 0 || value > 16) return match;
    filters.storage_min_gb = value * 1024;
    return " ";
  });

  text = text.replace(
    /(\d+)\s*gb\s*(ssd|hdd|emmc|nvme|storage)/g,
    (match, n, type) => {
      const value = Number(n);
      if (!Number.isFinite(value) || value < 32) return match;
      filters.storage_min_gb = Math.max(filters.storage_min_gb ?? 0, value);
      const canonical = String(type).toLowerCase() === "nvme" ? "SSD" : String(type).toUpperCase();
      if (["SSD", "HDD", "EMMC"].includes(canonical)) {
        filters.storage_type = [canonical === "EMMC" ? "eMMC" : canonical];
      }
      return " ";
    }
  );
  text = text.replace(/(ssd|hdd|emmc|nvme)\s*(\d+)\s*gb/g, (match, type, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value < 32) return match;
    filters.storage_min_gb = Math.max(filters.storage_min_gb ?? 0, value);
    const canonical = String(type).toLowerCase() === "nvme" ? "SSD" : String(type).toUpperCase();
    filters.storage_type = [canonical === "EMMC" ? "eMMC" : canonical];
    return " ";
  });

  // --- RAM with explicit context ---
  text = text.replace(/(\d+)\s*gb\s*(?:ram|memory|ddr\d?)/g, (match, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value < 4 || value > 128) return match;
    filters.ram_min_gb = Math.max(filters.ram_min_gb ?? 0, value);
    return " ";
  });
  text = text.replace(/(?:ram|memory)\s*(\d+)\s*gb/g, (match, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value < 4 || value > 128) return match;
    filters.ram_min_gb = Math.max(filters.ram_min_gb ?? 0, value);
    return " ";
  });

  // --- Standalone GB / TB tokens ---
  text = text.replace(/\b(\d+)\s*(gb|tb)\b/g, (match, n, unit) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value <= 0) return match;
    if (String(unit) === "tb" || value >= 128) {
      const gb = String(unit) === "tb" ? value * 1024 : value;
      if (gb >= 64 && gb <= 8192) {
        filters.storage_min_gb = Math.max(filters.storage_min_gb ?? 0, gb);
        return " ";
      }
      return match;
    }
    if (value >= 4 && value <= 128) {
      filters.ram_min_gb = Math.max(filters.ram_min_gb ?? 0, value);
      return " ";
    }
    return match;
  });

  // Standalone storage type word
  const storageTypeMatch = text.match(/\b(ssd|hdd|emmc|nvme)\b/);
  if (storageTypeMatch) {
    const canonical =
      storageTypeMatch[1] === "nvme" ? "SSD" : storageTypeMatch[1].toUpperCase();
    filters.storage_type = [canonical === "EMMC" ? "eMMC" : canonical];
    consume(new RegExp(`\\b${storageTypeMatch[1]}\\b`, "g"));
  }
  if (filters.storage_min_gb !== undefined) {
    constraints.push({ key: "storage_min", label: `${filters.storage_min_gb} GB+ storage` });
  }
  if (filters.ram_min_gb !== undefined) {
    constraints.push({ key: "ram_min", label: `${filters.ram_min_gb} GB+ RAM` });
  }

  // --- GPU ---
  text = text.replace(/\b(rtx|gtx)\s*(\d{3,4})(?:\s*(ti|super))?\b/g, (match, family, digits, suffix) => {
    filters.gpu_model_contains = `${family} ${digits}${suffix ? ` ${suffix}` : ""}`.toLowerCase();
    filters.gpu_type = "dedicated";
    return " ";
  });
  if (filters.gpu_model_contains) {
    constraints.push({ key: "gpu_model", label: `GPU "${filters.gpu_model_contains.toUpperCase()}"` });
  } else if (/\b(rtx|gtx|nvidia|dgpu|dedicated\s+gpu|dedicated\s+graphics)\b/.test(text)) {
    filters.gpu_type = "dedicated";
    consume(/\b(rtx|gtx|nvidia|dgpu|dedicated\s+gpu|dedicated\s+graphics)\b/g);
  }
  if (/\bintegrated\s+(?:gpu|graphics)\b/.test(text)) {
    filters.gpu_type = "integrated";
    consume(/\bintegrated\s+(?:gpu|graphics)\b/g);
  }
  if (filters.gpu_type) {
    constraints.push({ key: "gpu_type", label: `${filters.gpu_type} graphics` });
  }

  // --- CPU ---
  const cpuFamilyMatches = Array.from(
    new Set(
      [
        ...Array.from(text.matchAll(/\b(i[3579])\b/g)).map((m) => m[1]),
        ...Array.from(text.matchAll(/\bryzen\s*([3579])\b/g)).map((m) => `ryzen ${m[1]}`),
        ...Array.from(text.matchAll(/\b(m[123])\b/g)).map((m) => m[1]),
      ]
    )
  );
  if (cpuFamilyMatches.length > 0) {
    filters.cpu_family = cpuFamilyMatches;
    for (const family of cpuFamilyMatches) {
      if (/^i[3579]$/.test(family)) consume(new RegExp(`\\b${family}\\b`, "g"));
      else if (family.startsWith("ryzen")) consume(/\bryzen\s*[3579]\b/g);
      else consume(new RegExp(`\\b${family}\\b`, "g"));
    }
  }
  if (/\bintel\b/.test(text)) {
    filters.cpu_brand = Array.from(new Set([...(filters.cpu_brand ?? []), "intel"]));
    consume(/\bintel\b/g);
  }
  if (/\bamd\b/.test(text)) {
    filters.cpu_brand = Array.from(new Set([...(filters.cpu_brand ?? []), "amd"]));
    consume(/\bamd\b/g);
  }
  if (/\bapple\s+silicon\b|\bm1\b|\bm2\b|\bm3\b/.test(text)) {
    filters.cpu_brand = Array.from(new Set([...(filters.cpu_brand ?? []), "apple"]));
  }
  if (filters.cpu_family) {
    constraints.push({ key: "cpu_family", label: `processor ${filters.cpu_family.join("/")}` });
  }

  // --- OS ---
  if (/\bwindows\b/.test(text)) {
    filters.os = ["windows"];
    consume(/\bwindows\b/g);
  } else if (/\bmacos\b|\bmac\s+os\b/.test(text)) {
    filters.os = ["macos"];
    consume(/\bmacos\b|\bmac\s+os\b/g);
  }
  if (filters.os) constraints.push({ key: "os", label: filters.os[0] });

  // --- Grade / warranty / battery numbers ---
  const gradeMatch = text.match(/\bgrade\s*([abc])\b/);
  if (gradeMatch) {
    filters.grade = [gradeMatch[1].toUpperCase()];
    consume(/\bgrade\s*[abc]\b/g);
    constraints.push({ key: "grade", label: `Grade ${gradeMatch[1].toUpperCase()}` });
  }

  text = text.replace(/(\d+)\s*(?:month|months|mo)\s*(?:warranty|warrenty)?/g, (match, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value < 1 || value > 36) return match;
    filters.warranty_min_months = value;
    return " ";
  });
  text = text.replace(/warranty\s*(?:of\s*)?(\d+)\s*(?:month|months|mo)?/g, (match, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value < 1 || value > 36) return match;
    filters.warranty_min_months = value;
    return " ";
  });
  if (filters.warranty_min_months !== undefined) {
    constraints.push({ key: "warranty_min", label: `${filters.warranty_min_months}+ month warranty` });
  }

  text = text.replace(/(\d{2,3})\s*%\s*(?:battery|health)?/g, (match, n) => {
    const value = Number(n);
    if (!Number.isFinite(value) || value < 40 || value > 100) return match;
    filters.battery_min_pct = value;
    return " ";
  });
  text = text.replace(
    /battery(?:\s+health)?\s*(?:above|over|at least|min|minimum|>=|:)?\s*(\d{2,3})/g,
    (match, n) => {
      const value = Number(n);
      if (!Number.isFinite(value) || value < 40 || value > 100) return match;
      filters.battery_min_pct = value;
      return " ";
    }
  );
  if (filters.battery_min_pct !== undefined) {
    constraints.push({ key: "battery_min", label: `${filters.battery_min_pct}%+ battery health` });
  }

  // --- Brands (alias-resolved) ---
  for (const [alias, canonical] of Object.entries(BRAND_ALIASES)) {
    const pattern = new RegExp(`(^|\\s)${alias.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "g");
    if (pattern.test(text)) {
      filters.brands = Array.from(new Set([...(filters.brands ?? []), canonical]));
      text = text.replace(pattern, " ");
    }
  }
  if (filters.brands && filters.brands.length > 0) {
    constraints.push({ key: "brand", label: filters.brands.join(" / ") });
  }

  // --- Use cases (hard filters) ---
  for (const entry of USE_CASE_TERMS) {
    for (const phrase of entry.phrases) {
      const escaped = phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
      const pattern = new RegExp(`(^|\\s)${escaped}(?=\\s|$)`);
      if (pattern.test(text)) {
        addUseCase(entry.useCase, phrase);
        text = text.replace(new RegExp(`(^|\\s)${escaped}(?=\\s|$)`, "g"), " ");
      }
    }
  }

  // --- Soft intents (boosts only) ---
  for (const phrase of SOFT_TERMS.cheap) {
    const pattern = new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`);
    if (pattern.test(text)) {
      intents.cheap = true;
      text = text.replace(new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "g"), " ");
    }
  }
  for (const phrase of SOFT_TERMS.light) {
    const pattern = new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`);
    if (pattern.test(text)) {
      intents.light = true;
      text = text.replace(new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "g"), " ");
    }
  }
  for (const phrase of SOFT_TERMS.battery) {
    const pattern = new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`);
    if (pattern.test(text)) {
      intents.battery = true;
      text = text.replace(new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "g"), " ");
    }
  }
  for (const phrase of SOFT_TERMS.best) {
    const pattern = new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`);
    if (pattern.test(text)) {
      intents.best = true;
      text = text.replace(new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "g"), " ");
    }
  }
  for (const phrase of SOFT_TERMS.newest) {
    const pattern = new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`);
    if (pattern.test(text)) {
      intents.newest = true;
      text = text.replace(new RegExp(`(^|\\s)${phrase.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}(?=\\s|$)`, "g"), " ");
    }
  }
  // "warranty" alone is a soft boost
  if (/\bwarranty\b|\bwarrenty\b/.test(text)) {
    constraints.push({ key: "warranty", label: "warranty" });
    consume(/\bwarranty\b|\bwarrenty\b/g);
  }

  const freeTokens = Array.from(
    new Set(
      tokenize(text).filter(
        (token) =>
          token.length > 0 &&
          !GENERIC_WORDS.has(token) &&
          !/^\d{1,3}$/.test(token) // stray small numbers like "14" without unit
      )
    )
  );

  // Trigram tokens include tokens before generic stripping? Keep meaningful free tokens.
  const trigramTokens = freeTokens;

  return {
    raw,
    normalized,
    parse_text: applyHinglish(normalized),
    filters,
    intents,
    free_tokens: freeTokens,
    trigram_tokens: trigramTokens,
    keyword_groups: expandKeywordGroups(freeTokens, synonymRows),
    constraints,
  };
}

/** Returns a copy of filters with one parsed constraint removed (relaxation). */
export function dropParsedConstraint(
  filters: SearchQueryFilters,
  key: string
): SearchQueryFilters {
  const next: SearchQueryFilters = { ...filters };
  const [group, value] = key.split(":");
  switch (group) {
    case "use_case": {
      next.use_cases = (next.use_cases ?? []).filter((tag) => tag !== value);
      if (next.use_cases.length === 0) delete next.use_cases;
      break;
    }
    case "max_price":
      delete next.max_price_paise;
      break;
    case "min_price":
      delete next.min_price_paise;
      break;
    case "brand":
      delete next.brands;
      break;
    case "ram_min":
      delete next.ram_min_gb;
      break;
    case "storage_min":
      delete next.storage_min_gb;
      break;
    case "storage_type":
      delete next.storage_type;
      break;
    case "gpu_model":
      delete next.gpu_model_contains;
      delete next.gpu_type;
      break;
    case "gpu_type":
      delete next.gpu_type;
      break;
    case "cpu_family":
      delete next.cpu_family;
      break;
    case "cpu_brand":
      delete next.cpu_brand;
      break;
    case "os":
      delete next.os;
      break;
    case "grade":
      delete next.grade;
      break;
    case "warranty_min":
      delete next.warranty_min_months;
      break;
    case "battery_min":
      delete next.battery_min_pct;
      break;
    case "screen":
      delete next.screen_min_in;
      delete next.screen_max_in;
      break;
    case "weight_max":
      delete next.weight_max_kg;
      break;
    default:
      break;
  }
  return next;
}

export interface SearchProductSpecs {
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

export interface SearchProduct {
  id: string;
  variant_id: string;
  handle: string;
  title: string;
  brand: string;
  model: string;
  subtitle: string;
  price_paise: number;
  mrp_paise: number | null;
  grade: string;
  battery_health_pct: number;
  warranty_months: number;
  in_stock: boolean;
  thumbnail_url: string;
  use_case_tags: string[];
  badges: string[];
  search_summary: string;
  specs: SearchProductSpecs;
}

export interface SearchFacetValue {
  value: string | number;
  label: string;
  count: number;
}

export type SearchFacets = Record<string, SearchFacetValue[]>;

export interface SearchRelaxation {
  key: string;
  label: string;
  count: number;
  remove_params?: string[];
  q?: string;
}

export interface SearchResponse {
  products: SearchProduct[];
  count: number;
  limit: number;
  offset: number;
  facets: SearchFacets;
  suggestions: string[];
  zero_result: boolean;
  relaxations?: SearchRelaxation[];
  closest_matches?: SearchProduct[];
  index_version?: string;
  /** Normalized query used for logging/analytics (safe to display). */
  normalized_query?: string;
  /** Active hard constraints (from query parsing + explicit filters) for chips. */
  constraints?: SearchConstraintLabel[];
  /** Soft intents from the query that boost ranking but never filter. */
  intents?: SearchQueryIntents;
  /** Current sort order. */
  sort?: SearchSort;
}

export interface SearchSuggestResponse {
  products: SearchProduct[];
  suggestions: string[];
  zero_result: boolean;
}

export const SEARCH_FACET_LABELS: Record<string, string> = {
  use_case: "Use case",
  budget: "Budget",
  portability: "Portability",
  grade: "Condition grade",
  brand: "Brand",
  availability: "Availability",
  ram_gb: "RAM",
  storage_gb: "Storage",
  storage_type: "Storage type",
  cpu_brand: "Processor brand",
  cpu_family: "Processor family",
  gpu_type: "Graphics",
  screen_size: "Screen size",
  battery_health: "Battery health",
  warranty_months: "Warranty",
  os: "Operating system",
};

export const SEARCH_BUDGET_BANDS: {
  value: string;
  label: string;
  min?: number;
  max?: number;
}[] = [
  { value: "under-25000", label: "Under ₹25,000", max: 2500000 },
  { value: "25000-40000", label: "₹25,000 – ₹40,000", min: 2500000, max: 4000000 },
  { value: "40000-60000", label: "₹40,000 – ₹60,000", min: 4000000, max: 6000000 },
  { value: "60000-plus", label: "₹60,000+", min: 6000000 },
];

/** Formats a facet value for UI chips/buttons. */
export function formatFacetValue(facet: string, value: string | number): string {
  if (facet === "ram_gb") return `${value} GB RAM`;
  if (facet === "storage_gb") {
    const numeric = Number(value);
    return numeric >= 1024 ? `${numeric / 1024} TB` : `${value} GB`;
  }
  if (facet === "grade") return `Grade ${value}`;
  if (facet === "gpu_type") return String(value).charAt(0).toUpperCase() + String(value).slice(1);
  if (facet === "use_case") return String(value).charAt(0).toUpperCase() + String(value).slice(1);
  if (facet === "cpu_brand") return String(value).charAt(0).toUpperCase() + String(value).slice(1);
  if (facet === "screen_size") return `${value}″`;
  return String(value);
}

/**
 * Maps a selected facet value to the flat query params understood by
 * `GET /store/search` and the `/search` results page.
 */
export function facetValueToQueryParams(
  facet: string,
  value: string | number
): Record<string, string> {
  const v = String(value);
  switch (facet) {
    case "use_case":
      return { use_case: v };
    case "brand":
      return { brand: v };
    case "grade":
      return { grade: v };
    case "ram_gb":
      return { ram_gb: v };
    case "storage_gb":
      return { storage_gb: v };
    case "storage_type":
      return { storage_type: v };
    case "cpu_brand":
      return { cpu_brand: v };
    case "cpu_family":
      return { cpu_family: v };
    case "gpu_type":
      return { gpu_type: v };
    case "os":
      return { os: v };
    case "screen_size":
      return { screen_size: v };
    case "budget": {
      const band = SEARCH_BUDGET_BANDS.find((item) => item.value === v);
      if (!band) return {};
      return {
        ...(band.min !== undefined ? { min_price_paise: String(band.min) } : {}),
        ...(band.max !== undefined ? { max_price_paise: String(band.max) } : {}),
      };
    }
    case "portability":
      return v === "lightweight" ? { weight_max_kg: "1.6" } : { weight_min_kg: "1.61" };
    case "battery_health": {
      if (v === "90-plus") return { battery_min_pct: "90" };
      if (v === "80-89") return { battery_min_pct: "80", battery_max_pct: "89" };
      if (v === "70-79") return { battery_min_pct: "70", battery_max_pct: "79" };
      if (v === "below-70") return { battery_max_pct: "69" };
      return {};
    }
    case "warranty_months":
      return { warranty_min_months: v };
    case "availability":
      return v === "in_stock" ? { in_stock_only: "true" } : { in_stock_only: "false" };
    default:
      return {};
  }
}

/** Builds the flat search URL query string (omitting empty/default values). */
export function buildSearchQueryString(
  params: Record<string, string | number | undefined | null>
): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    query.set(key, String(value));
  }
  return query.toString();
}
