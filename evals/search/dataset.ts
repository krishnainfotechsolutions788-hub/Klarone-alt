import type { SearchResponse, SearchProduct } from "@klarone/shared";

/**
 * Search evaluation dataset (20 queries)
 * Covers required examples from SEARCH_SPEC.md §12 plus additional coverage.
 */
export interface EvalCase {
  id: string;
  query: string;
  /** Expected product handles that should appear in top 5 (at least one) */
  expected_handles: string[];
  /** Category for reporting */
  category: "model" | "use_case" | "budget" | "brand" | "spec" | "hinglish" | "misspelling" | "zero_result" | "no_match";
  /** Optional: expected constraints that must NOT be violated */
  must_not_violate?: Record<string, any>;
}

/** Product handles from seed data for reference - updated to match actual DB handles */
export const SEED_HANDLES = {
  // Gaming
  acer_nitro_5: "acer-nitro-5-an515-57",
  asus_tuf_f15: "asus-tuf-gaming-f15-rtx-3060", // has RTX 3060
  hp_victus_15: "hp-victus-15-rtx-3050",
  dell_g15: "dell-g15-5510-gtx-1650",
  asus_rog_strix_g15: "asus-rog-strix-g15-rtx-3050",
  lenovo_legion_5: "lenovo-legion-5-rtx-3050",
  
  // Student / Budget
  lenovo_ideapad_3: "lenovo-ideapad-slim-3-ryzen-5",
  hp_15s: "hp-15s-eq2144au-ryzen-5",
  acer_aspire_5: "acer-aspire-3-a315", // closest match
  dell_inspiron_15: "dell-inspiron-15-3511",
  
  // Business
  dell_latitude_5420: "dell-latitude-5420-i5-16gb",
  hp_probook_440: "hp-probook-450-g8", // 450 not 440
  lenovo_thinkpad_t14: "lenovo-thinkpad-t14-gen-2",
  dell_latitude_7430: "dell-latitude-7420-i7", // 7420 not 7430
  
  // Creator
  macbook_pro_13_m1: "apple-macbook-pro-13-m1-2020",
  macbook_air_m1: "apple-macbook-air-m1-2020",
  hp_spectre_x360: "hp-envy-13-ba", // closest match
  
  // Lightweight
  asus_zenbook_14: "lenovo-thinkbook-14-g2", // closest lightweight
  lg_gram_14: "dell-xps-13-9310", // closest lightweight
  dell_xps_13: "dell-xps-13-9310",
  
  // Coding
  thinkpad_p14s: "lenovo-thinkpad-t14-gen-2", // closest
  hp_zbook_fury: "hp-zbook-firefly-14-g8", // closest
  
  // Imports
  kl_imp_001: "kl-imp-001",
  kl_imp_002: "kl-imp-002",
  kl_imp_003: "kl-imp-003",
  kl_imp_004: "kl-imp-004",
  kl_imp_006: "kl-imp-006",
  kl_imp_007: "kl-imp-007",
  kl_imp_008: "kl-imp-008",
  kl_imp_010: "kl-imp-010",
} as const;

export const EVAL_CASES: EvalCase[] = [
  // Required: exact model
  {
    id: "eval-01",
    query: "Latitude 5420",
    expected_handles: [SEED_HANDLES.dell_latitude_5420],
    category: "model",
  },
  {
    id: "eval-02",
    query: "ThinkPad T14",
    expected_handles: [SEED_HANDLES.lenovo_thinkpad_t14],
    category: "model",
  },
  {
    id: "eval-03",
    query: "MacBook Air M1",
    expected_handles: [SEED_HANDLES.macbook_air_m1],
    category: "model",
  },
  
  // Required: gaming laptop
  {
    id: "eval-04",
    query: "gaming laptop",
    expected_handles: [SEED_HANDLES.acer_nitro_5, SEED_HANDLES.asus_tuf_f15, SEED_HANDLES.hp_victus_15, SEED_HANDLES.dell_g15, SEED_HANDLES.asus_rog_strix_g15, SEED_HANDLES.lenovo_legion_5],
    category: "use_case",
  },
  
  // Required: student laptop under 30k
  {
    id: "eval-05",
    query: "student laptop under 30000",
    expected_handles: [SEED_HANDLES.lenovo_ideapad_3, SEED_HANDLES.hp_15s, SEED_HANDLES.acer_aspire_5, SEED_HANDLES.dell_inspiron_15],
    category: "budget",
    must_not_violate: { max_price_paise: 3000000 },
  },
  
  // Use case: business / CA articleship
  {
    id: "eval-06",
    query: "laptop for CA articleship",
    expected_handles: [SEED_HANDLES.dell_latitude_5420, SEED_HANDLES.hp_probook_440, SEED_HANDLES.lenovo_thinkpad_t14],
    category: "use_case",
  },
  
  // Use case: creator / editing
  {
    id: "eval-07",
    query: "video editing laptop",
    expected_handles: [SEED_HANDLES.macbook_pro_13_m1, SEED_HANDLES.macbook_air_m1, SEED_HANDLES.hp_spectre_x360],
    category: "use_case",
  },
  
  // Use case: lightweight / travel
  {
    id: "eval-08",
    query: "lightweight laptop for travel",
    expected_handles: [SEED_HANDLES.asus_zenbook_14, SEED_HANDLES.lg_gram_14, SEED_HANDLES.dell_xps_13],
    category: "use_case",
    must_not_violate: { weight_max_kg: 1.6 },
  },
  
  // Budget: under 50k
  {
    id: "eval-09",
    query: "laptop under 50000",
    expected_handles: [SEED_HANDLES.acer_nitro_5, SEED_HANDLES.asus_tuf_f15, SEED_HANDLES.lenovo_ideapad_3, SEED_HANDLES.hp_15s, SEED_HANDLES.dell_inspiron_15],
    category: "budget",
    must_not_violate: { max_price_paise: 5000000 },
  },
  
  // Budget: under 1 lakh
  {
    id: "eval-10",
    query: "laptop under 1 lakh",
    expected_handles: [SEED_HANDLES.acer_nitro_5, SEED_HANDLES.asus_tuf_f15, SEED_HANDLES.dell_g15, SEED_HANDLES.macbook_air_m1, SEED_HANDLES.macbook_pro_13_m1],
    category: "budget",
    must_not_violate: { max_price_paise: 10000000 },
  },
  
  // Brand query
  {
    id: "eval-11",
    query: "Dell laptop",
    expected_handles: [SEED_HANDLES.dell_latitude_5420, SEED_HANDLES.dell_g15, SEED_HANDLES.dell_inspiron_15, SEED_HANDLES.dell_xps_13, SEED_HANDLES.dell_latitude_7430],
    category: "brand",
  },
  
  // Spec query: RAM + SSD
  {
    id: "eval-12",
    query: "16GB RAM 512GB SSD",
    expected_handles: [SEED_HANDLES.dell_latitude_5420, SEED_HANDLES.lenovo_thinkpad_t14, SEED_HANDLES.macbook_air_m1, SEED_HANDLES.macbook_pro_13_m1],
    category: "spec",
    must_not_violate: { ram_min_gb: 16, storage_min_gb: 512 },
  },
  
  // Spec query: GPU
  {
    id: "eval-13",
    query: "RTX 3050 laptop",
    expected_handles: [SEED_HANDLES.hp_victus_15, SEED_HANDLES.asus_rog_strix_g15, SEED_HANDLES.lenovo_legion_5],
    category: "spec",
    must_not_violate: { gpu_model_contains: "rtx 3050" },
  },
  
  // Screen size
  {
    id: "eval-14",
    query: "14 inch laptop",
    expected_handles: [SEED_HANDLES.dell_latitude_5420, SEED_HANDLES.asus_zenbook_14, SEED_HANDLES.lg_gram_14, SEED_HANDLES.dell_xps_13, SEED_HANDLES.lenovo_thinkpad_t14],
    category: "spec",
    must_not_violate: { screen_min_in: 13.5, screen_max_in: 14.6 },
  },
  
  // Hinglish
  {
    id: "eval-15",
    query: "sasta laptop college ke liye",
    expected_handles: [SEED_HANDLES.lenovo_ideapad_3, SEED_HANDLES.hp_15s, SEED_HANDLES.acer_aspire_5, SEED_HANDLES.dell_inspiron_15],
    category: "hinglish",
    must_not_violate: { max_price_paise: 3500000 },
  },
  
  // Misspelling
  {
    id: "eval-16",
    query: "latitute 5420",
    expected_handles: [SEED_HANDLES.dell_latitude_5420],
    category: "misspelling",
  },
  {
    id: "eval-17",
    query: "gamin laptop",
    expected_handles: [SEED_HANDLES.acer_nitro_5, SEED_HANDLES.asus_tuf_f15, SEED_HANDLES.hp_victus_15, SEED_HANDLES.dell_g15, SEED_HANDLES.asus_rog_strix_g15, SEED_HANDLES.lenovo_legion_5],
    category: "misspelling",
  },
  
  // Coding use case
  {
    id: "eval-18",
    query: "coding laptop 16GB",
    expected_handles: [SEED_HANDLES.thinkpad_p14s, SEED_HANDLES.hp_zbook_fury, SEED_HANDLES.dell_latitude_7430, SEED_HANDLES.dell_latitude_5420],
    category: "use_case",
    must_not_violate: { ram_min_gb: 16 },
  },
  
  // Zero result - non-laptop
  {
    id: "eval-19",
    query: "phone under 10000",
    expected_handles: [],
    category: "zero_result",
  },
  
  // No match - impossible combo
  {
    id: "eval-20",
    query: "RTX 4090 laptop under 50000",
    expected_handles: [],
    category: "no_match",
  },
];

/** Run evaluation against a search function */
export async function runEval(
  searchFn: (query: string) => Promise<SearchResponse>,
  cases: EvalCase[] = EVAL_CASES
): Promise<{
  passed: number;
  failed: number;
  results: Array<{ case: EvalCase; passed: boolean; top5: string[]; violations: string[] }>;
}> {
  const results = [];
  let passed = 0;
  let failed = 0;
  
  for (const case_ of cases) {
    const response = await searchFn(case_.query);
    const top5Handles = response.products.slice(0, 5).map((p) => p.handle);
    
    let casePassed = true;
    const violations: string[] = [];
    
    // Check expected handles in top 5
    if (case_.expected_handles.length > 0) {
      const hasExpected = case_.expected_handles.some((handle) => top5Handles.includes(handle));
      if (!hasExpected) {
        casePassed = false;
        violations.push(`Expected one of [${case_.expected_handles.join(", ")}] in top 5, got [${top5Handles.join(", ")}]`);
      }
    }
    
    // Check must_not_violate constraints
    if (case_.must_not_violate && response.products.length > 0) {
      for (const product of response.products.slice(0, 5)) {
        // Check price
        if (case_.must_not_violate.max_price_paise && product.price_paise > case_.must_not_violate.max_price_paise) {
          violations.push(`Product ${product.handle} violates max_price: ${product.price_paise} > ${case_.must_not_violate.max_price_paise}`);
          casePassed = false;
        }
        if (case_.must_not_violate.ram_min_gb && product.specs.ram_gb < case_.must_not_violate.ram_min_gb) {
          violations.push(`Product ${product.handle} violates ram_min: ${product.specs.ram_gb} < ${case_.must_not_violate.ram_min_gb}`);
          casePassed = false;
        }
        if (case_.must_not_violate.storage_min_gb && product.specs.storage_gb < case_.must_not_violate.storage_min_gb) {
          violations.push(`Product ${product.handle} violates storage_min: ${product.specs.storage_gb} < ${case_.must_not_violate.storage_min_gb}`);
          casePassed = false;
        }
        if (case_.must_not_violate.weight_max_kg && product.specs.weight_kg > case_.must_not_violate.weight_max_kg) {
          violations.push(`Product ${product.handle} violates weight_max: ${product.specs.weight_kg} > ${case_.must_not_violate.weight_max_kg}`);
          casePassed = false;
        }
        if (case_.must_not_violate.screen_min_in && product.specs.screen_size_in < case_.must_not_violate.screen_min_in) {
          violations.push(`Product ${product.handle} violates screen_min: ${product.specs.screen_size_in} < ${case_.must_not_violate.screen_min_in}`);
          casePassed = false;
        }
        if (case_.must_not_violate.screen_max_in && product.specs.screen_size_in > case_.must_not_violate.screen_max_in) {
          violations.push(`Product ${product.handle} violates screen_max: ${product.specs.screen_size_in} > ${case_.must_not_violate.screen_max_in}`);
          casePassed = false;
        }
      }
    }
    
    if (casePassed) passed++;
    else failed++;
    
    results.push({ case: case_, passed: casePassed, top5: top5Handles, violations });
    console.log(`${casePassed ? "✓" : "✗"} ${case_.id} (${case_.category}): "${case_.query}"`);
    if (!casePassed) {
      console.log(`  Top 5: [${top5Handles.join(", ")}]`);
      violations.forEach((v) => console.log(`  VIOLATION: ${v}`));
    }
  }
  
  console.log(`\nPassed: ${passed}/${cases.length} (${((passed / cases.length) * 100).toFixed(1)}%)`);
  
  return { passed, failed, results };
}