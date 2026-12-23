import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getPg, rowsOf } from "../../../../lib/pg";

function parseDate(value: unknown, fallback: Date): Date {
  if (typeof value !== "string" || !value.trim()) return fallback;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : fallback;
}

/**
 * GET /admin/search/insights?period=7|30|90&from=&to=
 * Anonymised search analytics from `search_log` (FR-046, `SEARCH_SPEC.md` §11).
 * Click-through metrics depend on click outcome logging (Phase 8 analytics);
 * `low_click_searches` stays empty until clicks are recorded.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const pg = getPg(req.scope);
  const query = req.query as Record<string, unknown>;
  const periodRaw = Number(query.period ?? 30);
  const days = [7, 30, 90].includes(periodRaw) ? periodRaw : 30;
  const now = new Date();
  const defaultFrom = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const from = parseDate(query.from, defaultFrom);
  const to = parseDate(query.to, now);

  const [overviewRows, topRows, zeroRows, lowClickRows] = await Promise.all([
    pg.raw(
      `select count(*)::int as total_searches,
              count(*) filter (where result_count = 0)::int as zero_result_searches,
              count(distinct normalized_query)::int as unique_queries
       from "search_log"
       where created_at >= ? and created_at <= ?`,
      [from, to]
    ),
    pg.raw(
      `select normalized_query as query,
              count(*)::int as searches,
              round(avg(result_count))::int as avg_results,
              max(created_at) as last_seen
       from "search_log"
       where created_at >= ? and created_at <= ?
       group by normalized_query
       order by searches desc, query asc
       limit 20`,
      [from, to]
    ),
    pg.raw(
      `select normalized_query as query,
              count(*)::int as searches,
              max(created_at) as last_seen
       from "search_log"
       where created_at >= ? and created_at <= ? and result_count = 0
       group by normalized_query
       order by searches desc, query asc
       limit 20`,
      [from, to]
    ),
    pg.raw(
      `select normalized_query as query,
              count(*)::int as searches,
              sum(case when clicked_product_id is not null then 1 else 0 end)::int as clicks
       from "search_log"
       where created_at >= ? and created_at <= ?
       group by normalized_query
       having count(*) >= 3
          and sum(case when clicked_product_id is not null then 1 else 0 end) > 0
          and (sum(case when clicked_product_id is not null then 1 else 0 end)::float / count(*)) < 0.1
       order by searches desc
       limit 20`,
      [from, to]
    ),
  ]);

  const overview = rowsOf(overviewRows)[0] ?? {
    total_searches: 0,
    zero_result_searches: 0,
    unique_queries: 0,
  };
  const total = Number(overview.total_searches) || 0;
  const zero = Number(overview.zero_result_searches) || 0;

  res.status(200).json({
    period: { days, from: from.toISOString(), to: to.toISOString() },
    overview: {
      total_searches: total,
      zero_result_searches: zero,
      zero_result_rate: total > 0 ? Math.round((zero / total) * 1000) / 1000 : 0,
      unique_queries: Number(overview.unique_queries) || 0,
    },
    top_searches: rowsOf(topRows),
    zero_result_searches: rowsOf(zeroRows),
    low_click_searches: rowsOf(lowClickRows),
  });
}
