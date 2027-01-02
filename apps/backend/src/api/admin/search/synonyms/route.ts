import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../lib/api";
import { runIdempotent } from "../../../../lib/idempotency";
import { getPg, rowsOf } from "../../../../lib/pg";
import { normalizeSynonymInput } from "../../../../lib/search-synonyms";

/**
 * GET /admin/search/synonyms - list synonym expansions.
 * POST /admin/search/synonyms - create a synonym expansion.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const pg = getPg(req.scope);
    const result = await pg.raw(
      `select id, term, synonyms, is_active, created_by, created_at, updated_at
       from "search_synonym"
       where deleted_at is null
       order by term asc`
    );
    const synonyms = rowsOf(result);
    res.status(200).json({ synonyms, count: synonyms.length });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "search_synonym_create", async () => {
      const pg = getPg(req.scope);
      const body = bodyOf(req);
      const input = normalizeSynonymInput(body.term, body.synonyms, body.is_active);
      if (typeof input === "string") {
        throw new CheckoutError("VALIDATION_ERROR", input);
      }

      const existing = rowsOf(
        await pg.raw(`select id from "search_synonym" where term = ? and deleted_at is null`, [
          input.term,
        ])
      );
      if (existing.length > 0) {
        throw new CheckoutError("CONFLICT", `Synonym term "${input.term}" already exists`, {
          field: "term",
          term: input.term,
        });
      }
      const actor = adminActorOf(req)!;
      const id = `syn_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      const rows = rowsOf<any>(
        await pg.raw(
          `insert into "search_synonym" (id, term, synonyms, is_active, created_by, created_at, updated_at)
           values (?, ?, ?, ?, ?, now(), now())
           returning id, term, synonyms, is_active, created_by, created_at, updated_at`,
          [id, input.term, input.synonyms, input.is_active, actor.userId]
        )
      );
      await writeAuditLog(req.scope, req, {
        actor,
        action: "search.synonym.created",
        resourceType: "search_synonym",
        resourceId: id,
        after: rows[0],
      });
      return { status: 201, body: { synonym: rows[0] } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
