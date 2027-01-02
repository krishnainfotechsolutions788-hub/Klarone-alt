import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { adminActorOf, writeAuditLog } from "../../../../../lib/access";
import { CheckoutError, bodyOf, handleRouteError } from "../../../../../lib/api";
import { runIdempotent } from "../../../../../lib/idempotency";
import { getPg, rowsOf } from "../../../../../lib/pg";
import { normalizeSynonymInput } from "../../../../../lib/search-synonyms";

/**
 * PATCH /admin/search/synonyms/:id - edit term, expansions, or active flag.
 * DELETE /admin/search/synonyms/:id - soft-delete (keeps audit history).
 */
export async function PATCH(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "search_synonym_update", async () => {
      const pg = getPg(req.scope);
      const id = String(req.params.id);
      const body = bodyOf(req);
      const existing = rowsOf<any>(
        await pg.raw(
          `select id, term, synonyms, is_active from "search_synonym" where id = ? and deleted_at is null`,
          [id]
        )
      )[0];
      if (!existing) {
        throw new CheckoutError("NOT_FOUND", "Synonym not found");
      }
      const input = normalizeSynonymInput(
        body.term ?? existing.term,
        body.synonyms ?? existing.synonyms,
        body.is_active ?? existing.is_active
      );
      if (typeof input === "string") {
        throw new CheckoutError("VALIDATION_ERROR", input);
      }

      if (input.term !== existing.term) {
        const conflict = rowsOf(
          await pg.raw(
            `select id from "search_synonym" where term = ? and id <> ? and deleted_at is null`,
            [input.term, id]
          )
        );
        if (conflict.length > 0) {
          throw new CheckoutError("CONFLICT", `Synonym term "${input.term}" already exists`, {
            field: "term",
            term: input.term,
          });
        }
      }
      const rows = rowsOf<any>(
        await pg.raw(
          `update "search_synonym"
           set term = ?, synonyms = ?, is_active = ?, updated_at = now()
           where id = ? and deleted_at is null
           returning id, term, synonyms, is_active, created_by, created_at, updated_at`,
          [input.term, input.synonyms, input.is_active, id]
        )
      );
      const actor = adminActorOf(req)!;
      await writeAuditLog(req.scope, req, {
        actor,
        action: "search.synonym.updated",
        resourceType: "search_synonym",
        resourceId: id,
        before: existing,
        after: rows[0],
      });
      return { status: 200, body: { synonym: rows[0] } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export async function DELETE(req: MedusaRequest, res: MedusaResponse) {
  try {
    await runIdempotent(req, res, req.scope, "search_synonym_delete", async () => {
      const pg = getPg(req.scope);
      const id = String(req.params.id);
      const existing = rowsOf<any>(
        await pg.raw(
          `select id, term, synonyms, is_active from "search_synonym" where id = ? and deleted_at is null`,
          [id]
        )
      )[0];
      if (!existing) {
        throw new CheckoutError("NOT_FOUND", "Synonym not found");
      }
      const rows = rowsOf(
        await pg.raw(
          `update "search_synonym" set deleted_at = now(), updated_at = now()
           where id = ? and deleted_at is null
           returning id`,
          [id]
        )
      );
      if (rows.length === 0) {
        throw new CheckoutError("NOT_FOUND", "Synonym not found");
      }
      const actor = adminActorOf(req)!;
      await writeAuditLog(req.scope, req, {
        actor,
        action: "search.synonym.deleted",
        resourceType: "search_synonym",
        resourceId: id,
        before: existing,
        after: { deleted: true },
      });
      return { status: 200, body: { id, deleted: true } };
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
