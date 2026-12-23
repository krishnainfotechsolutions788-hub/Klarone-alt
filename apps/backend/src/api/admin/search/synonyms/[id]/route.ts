import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getPg, rowsOf } from "../../../../../lib/pg";
import { normalizeSynonymInput, validationError } from "../../../../../lib/search-synonyms";

/**
 * PATCH /admin/search/synonyms/:id — edit term, expansions, or active flag.
 * DELETE /admin/search/synonyms/:id — soft-delete (keeps audit history).
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  const pg = getPg(req.scope);
  const id = String(req.params.id);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const existing = rowsOf(
    await pg.raw(`select id, term, synonyms, is_active from "search_synonym" where id = ? and deleted_at is null`, [id])
  )[0];
  if (!existing) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Synonym not found" } });
    return;
  }
  const input = normalizeSynonymInput(
    body.term ?? existing.term,
    body.synonyms ?? existing.synonyms,
    body.is_active ?? existing.is_active
  );
  if (typeof input === "string") return validationError(res, input);

  if (input.term !== existing.term) {
    const conflict = rowsOf(
      await pg.raw(`select id from "search_synonym" where term = ? and id <> ? and deleted_at is null`, [
        input.term,
        id,
      ])
    );
    if (conflict.length > 0) {
      res.status(409).json({
        error: { code: "CONFLICT", message: `Synonym term "${input.term}" already exists` },
      });
      return;
    }
  }
  const rows = rowsOf(
    await pg.raw(
      `update "search_synonym"
       set term = ?, synonyms = ?, is_active = ?, updated_at = now()
       where id = ? and deleted_at is null
       returning id, term, synonyms, is_active, created_by, created_at, updated_at`,
      [input.term, input.synonyms, input.is_active, id]
    )
  );
  res.status(200).json({ synonym: rows[0] });
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  const pg = getPg(req.scope);
  const id = String(req.params.id);
  const rows = rowsOf(
    await pg.raw(
      `update "search_synonym" set deleted_at = now(), updated_at = now()
       where id = ? and deleted_at is null
       returning id`,
      [id]
    )
  );
  if (rows.length === 0) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Synonym not found" } });
    return;
  }
  res.status(200).json({ id, deleted: true });
}
