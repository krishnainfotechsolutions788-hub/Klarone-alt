import type { MedusaContainer, ExecArgs } from "@medusajs/framework/types";
import { runSearch } from "../../apps/backend/src/lib/search-query";
import { runEval, EVAL_CASES } from "./dataset";

export default async function runSearchEval({ container }: { container: MedusaContainer } | ExecArgs) {
  console.log("Running search evaluation...\n");
  
  const searchFn = async (query: string) => {
    return runSearch(container, { q: query, facets: false, limit: 20 });
  };
  
  const { passed, failed, results } = await runEval(searchFn, EVAL_CASES);
  
  console.log("\n=== Summary ===");
  console.log(`Total: ${EVAL_CASES.length}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Pass rate: ${((passed / EVAL_CASES.length) * 100).toFixed(1)}%`);
  
  // Per-category breakdown
  const categories = [...new Set(EVAL_CASES.map((c) => c.category))];
  for (const cat of categories) {
    const catCases = EVAL_CASES.filter((c) => c.category === cat);
    const catResults = results.filter((r) => r.case.category === cat);
    const catPassed = catResults.filter((r) => r.passed).length;
    console.log(`  ${cat}: ${catPassed}/${catCases.length}`);
  }
  
  // Exit code for CI
  if (failed > 0) {
    process.exitCode = 1;
  }
}
