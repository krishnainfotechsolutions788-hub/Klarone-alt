import type { MedusaContainer, ExecArgs } from "@medusajs/framework/types";
import { SEED_SEARCH_SYNONYMS } from "@klarone/shared";
import { getPg, rowsOf } from "../lib/pg";

/**
 * Seeds editable synonym rows from `SEED_SEARCH_SYNONYMS`
 * (`SEARCH_SPEC.md` §8). Idempotent: existing terms are left untouched so
 * admin edits are preserved.
 * Run with: `pnpm --filter @klarone/backend search:seed-synonyms`
 */
export default async function searchSeedSynonyms({
  container,
}: { container: MedusaContainer } | ExecArgs) {
  const pg = getPg(container);
  let inserted = 0;
  for (const row of SEED_SEARCH_SYNONYMS) {
    const existing = rowsOf(
      await pg.raw(`select id from "search_synonym" where term = ? and deleted_at is null`, [
        row.term,
      ])
    );
    if (existing.length > 0) continue;
    const id = `syn_seed_${row.term.replace(/[^a-z0-9]/g, "_")}`;
    await pg.raw(
      `insert into "search_synonym" (id, term, synonyms, is_active, created_by, created_at, updated_at)
       values (?, ?, ?, true, 'seed', now(), now())
       on conflict (id) do update set synonyms = excluded.synonyms, is_active = true, deleted_at = null, updated_at = now()`,
      [id, row.term, row.synonyms]
    );
    inserted += 1;
  }
  console.log(`Search synonyms seeded: ${inserted} inserted, ${SEED_SEARCH_SYNONYMS.length - inserted} already present.`);
}
