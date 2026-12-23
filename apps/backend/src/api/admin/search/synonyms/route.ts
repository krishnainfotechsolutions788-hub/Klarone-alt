import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getPg, rowsOf } from "../../../../lib/pg";
import { normalizeSynonymInput, validationError } from "../../../../lib/search-synonyms";

/**
 * GET /admin/search/synonyms — list synonym expansions.
 * POST /admin/search/synonyms — create a synonym expansion.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const pg = getPg(req.scope);
  const result = await pg.raw(
    `select id, term, synonyms, is_active, created_by, created_at, updated_at
     from "search_synonym"
     where deleted_at is null
     order by term asc`
  );
  const synonyms = rowsOf(result);
  res.status(200).json({ synonyms, count: synonyms.length });
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const pg = getPg(req.scope);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const input = normalizeSynonymInput(body.term, body.synonyms, body.is_active);
  if (typeof input === "string") return validationError(res, input);

  const existing = rowsOf(
    await pg.raw(`select id from "search_synonym" where term = ? and deleted_at is null`, [input.term])
  );
  if (existing.length > 0) {
    res.status(409).json({
      error: { code: "CONFLICT", message: `Synonym term "${input.term}" already exists` },
    });
    return;
  }
  const actor = (req as any).auth_context?.actor_id ?? null;
  const id = `syn_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const rows = rowsOf(
    await pg.raw(
      `insert into "search_synonym" (id, term, synonyms, is_active, created_by, created_at, updated_at)
       values (?, ?, ?, ?, ?, now(), now())
       returning id, term, synonyms, is_active, created_by, created_at, updated_at`,
      [id, input.term, input.synonyms, input.is_active, actor]
    )
  );
  res.status(201).json({ synonym: rows[0] });
}
