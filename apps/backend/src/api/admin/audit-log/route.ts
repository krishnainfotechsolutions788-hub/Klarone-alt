import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { handleRouteError, sendError } from "../../../lib/api";
import { getPg, rowsOf } from "../../../lib/pg";

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

/**
 * GET /admin/audit-log — append-only audit trail viewer (Super Admin).
 * Filters: actor_user_id, action, resource_type, resource_id, from, to;
 * pagination: limit (default 50, max 200), offset.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  try {
    const pg = getPg(req.scope);
    const query = (req.query ?? {}) as Record<string, unknown>;
    const clauses: string[] = [];
    const params: unknown[] = [];

    const exact = (column: string, key: string) => {
      const raw = query[key];
      if (typeof raw === "string" && raw.trim()) {
        clauses.push(`"${column}" = ?`);
        params.push(raw.trim());
      }
    };
    exact("actor_user_id", "actor_user_id");
    exact("action", "action");
    exact("resource_type", "resource_type");
    exact("resource_id", "resource_id");

    const from = parseDate(query.from);
    if (from) {
      clauses.push(`"created_at" >= ?`);
      params.push(from);
    }
    const to = parseDate(query.to);
    if (to) {
      clauses.push(`"created_at" <= ?`);
      params.push(to);
    }
    if (typeof query.from === "string" && query.from.trim() && !from) {
      sendError(req, res, "VALIDATION_ERROR", "from must be a valid ISO date.", { field: "from" });
      return;
    }
    if (typeof query.to === "string" && query.to.trim() && !to) {
      sendError(req, res, "VALIDATION_ERROR", "to must be a valid ISO date.", { field: "to" });
      return;
    }

    const limitRaw = Number(query.limit ?? 50);
    const limit = Number.isFinite(limitRaw) ? Math.min(200, Math.max(1, Math.floor(limitRaw))) : 50;
    const offsetRaw = Number(query.offset ?? 0);
    const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.floor(offsetRaw)) : 0;

    const where = clauses.length > 0 ? `where ${clauses.join(" and ")}` : "";
    const countRows = rowsOf<{ count: number }>(
      await pg.raw(`select count(*)::int as count from "audit_log" ${where}`, params)
    );
    const rows = rowsOf<Record<string, unknown>>(
      await pg.raw(
        `select id, actor_user_id, actor_role, action, resource_type, resource_id,
                before_state, after_state, ip_hash, request_id, created_at
           from "audit_log"
           ${where}
          order by created_at desc, id desc
          limit ? offset ?`,
        [...params, limit, offset]
      )
    );
    res.status(200).json({
      audit_log: rows,
      count: Number(countRows[0]?.count ?? 0),
      limit,
      offset,
    });
  } catch (error) {
    handleRouteError(req, res, error);
  }
}

export const AUTHENTICATE = false;
