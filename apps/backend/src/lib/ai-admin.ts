import { randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  AI_OUTCOME_EVENT_TYPES,
  DEFAULT_AI_CONFIG,
  redactPii,
  type AiConfig,
} from "@klarone/shared";
import { CheckoutError, isRecord } from "./api";
import { getPg, rowsOf } from "./pg";
import { istDay, loadAiConfig, loadPromptVersion } from "./ai-store";
import { getR2Config, presignR2Get, putR2Object } from "./r2";

function shortId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

function safeRedact(value: unknown): string {
  return redactPii(String(value ?? "")).text;
}

function parseDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export function parseAiDateRange(
  fromRaw: unknown,
  toRaw: unknown,
  defaultDays = 30
): { from: Date; to: Date } {
  const now = new Date();
  const to = parseDate(toRaw) ?? now;
  const from = parseDate(fromRaw) ?? new Date(to.getTime() - defaultDays * 24 * 60 * 60 * 1000);
  if (from.getTime() > to.getTime()) return { from: to, to: from };
  return { from, to };
}

function ratio(numerator: number, denominator: number): number {
  if (!denominator || denominator <= 0) return 0;
  return Math.round((numerator / denominator) * 10000) / 10000;
}

function roundMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 10) / 10;
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export interface AiSessionListFilters {
  outcome?: string;
  feedback?: string;
  fallback_used?: string;
  entry_point?: string;
  model_id?: string;
  prompt_version?: string;
  from?: string;
  to?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

function serializeSessionRow(row: any) {
  return {
    id: String(row.id),
    anon_user_id: String(row.anon_user_id),
    entry_point: String(row.entry_point ?? "direct"),
    status: String(row.status ?? "active"),
    prompt_version: String(row.prompt_version ?? "v1"),
    primary_model: String(row.primary_model ?? ""),
    fallback_used: Boolean(row.fallback_used),
    total_turns: Number(row.total_turns ?? 0),
    total_tokens: Number(row.total_tokens ?? 0),
    estimated_cost_usd_micros: Number(row.estimated_cost_usd_micros ?? 0),
    last_activity_at: iso(row.last_activity_at),
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    turn_count: Number(row.turn_count ?? row.total_turns ?? 0),
    feedback: {
      total: Number(row.feedback_total ?? 0),
      up: Number(row.feedback_up ?? 0),
      down: Number(row.feedback_down ?? 0),
    },
    outcomes: {
      total: Number(row.outcome_total ?? 0),
      pdp_click: Number(row.outcome_pdp_click ?? 0),
      add_to_cart: Number(row.outcome_add_to_cart ?? 0),
      purchase: Number(row.outcome_purchase ?? 0),
    },
  };
}

export async function listAiSessions(
  container: MedusaContainer,
  filters: AiSessionListFilters = {}
) {
  const pg = getPg(container);
  const clauses: string[] = [`s.deleted_at is null`];
  const params: unknown[] = [];

  const range = parseAiDateRange(filters.from, filters.to, 90);
  if (filters.from) {
    clauses.push(`s.created_at >= ?`);
    params.push(range.from);
  }
  if (filters.to) {
    clauses.push(`s.created_at <= ?`);
    params.push(range.to);
  }
  if (filters.fallback_used !== undefined && filters.fallback_used !== "") {
    const normalized = String(filters.fallback_used).toLowerCase();
    const expected = normalized === "true" || normalized === "1" ? true : normalized === "false" || normalized === "0" ? false : null;
    if (expected !== null) {
      clauses.push(`s.fallback_used = ?`);
      params.push(expected);
    }
  }
  if (filters.entry_point) {
    clauses.push(`s.entry_point = ?`);
    params.push(filters.entry_point);
  }
  if (filters.prompt_version) {
    clauses.push(
      `(s.prompt_version = ? or exists (select 1 from "ai_turn" t where t.session_id = s.id and t.prompt_version = ?))`
    );
    params.push(filters.prompt_version, filters.prompt_version);
  }
  if (filters.model_id) {
    clauses.push(
      `(s.primary_model = ? or exists (select 1 from "ai_turn" t where t.session_id = s.id and t.model_id = ?))`
    );
    params.push(filters.model_id, filters.model_id);
  }
  if (filters.outcome) {
    const outcome = String(filters.outcome).toLowerCase();
    if (outcome === "purchased" || outcome === "purchase") {
      clauses.push(
        `exists (select 1 from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'purchase')`
      );
    } else if (outcome === "add_to_cart" || outcome === "cart_add") {
      clauses.push(
        `exists (select 1 from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'add_to_cart')`
      );
    } else if (outcome === "pdp_click" || outcome === "click") {
      clauses.push(
        `exists (select 1 from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'pdp_click')`
      );
    } else if (outcome === "no_purchase") {
      clauses.push(
        `not exists (select 1 from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'purchase')`
      );
    } else if (outcome === "no_outcome" || outcome === "none") {
      clauses.push(
        `not exists (select 1 from "ai_outcome_event" o where o.session_id = s.id)`
      );
    } else if (outcome === "feedback_up" || outcome === "positive_feedback") {
      clauses.push(
        `exists (select 1 from "ai_feedback" f where f.session_id = s.id and f.rating = 'up')`
      );
    } else if (outcome === "feedback_down" || outcome === "negative_feedback") {
      clauses.push(
        `exists (select 1 from "ai_feedback" f where f.session_id = s.id and f.rating = 'down')`
      );
    } else if ((AI_OUTCOME_EVENT_TYPES as readonly string[]).includes(outcome)) {
      clauses.push(
        `exists (select 1 from "ai_outcome_event" o where o.session_id = s.id and o.event_type = ?)`
      );
      params.push(outcome);
    }
  }
  if (filters.feedback) {
    const feedback = String(filters.feedback).toLowerCase();
    if (feedback === "up" || feedback === "positive") {
      clauses.push(
        `exists (select 1 from "ai_feedback" f where f.session_id = s.id and f.rating = 'up')`
      );
    } else if (feedback === "down" || feedback === "negative") {
      clauses.push(
        `exists (select 1 from "ai_feedback" f where f.session_id = s.id and f.rating = 'down')`
      );
    } else if (feedback === "any") {
      clauses.push(`exists (select 1 from "ai_feedback" f where f.session_id = s.id)`);
    } else if (feedback === "none" || feedback === "no_feedback") {
      clauses.push(`not exists (select 1 from "ai_feedback" f where f.session_id = s.id)`);
    } else {
      clauses.push(
        `exists (select 1 from "ai_feedback" f where f.session_id = s.id and f.rating = ?)`
      );
      params.push(feedback);
    }
  }
  if (filters.q && filters.q.trim()) {
    const q = `%${filters.q.trim().toLowerCase()}%`;
    clauses.push(
      `(lower(s.id) like ? or exists (
         select 1 from "ai_turn" t
          where t.session_id = s.id
            and (lower(t.user_message_redacted) like ? or lower(t.assistant_message_redacted) like ?)
       ))`
    );
    params.push(q, q, q);
  }

  const where = `where ${clauses.join(" and ")}`;
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 50)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));

  const rows = rowsOf<any>(
    await pg.raw(
      `select s.*,
              (select count(*)::int from "ai_turn" t where t.session_id = s.id) as turn_count,
              (select count(*)::int from "ai_feedback" f where f.session_id = s.id) as feedback_total,
              (select count(*)::int from "ai_feedback" f where f.session_id = s.id and f.rating = 'up') as feedback_up,
              (select count(*)::int from "ai_feedback" f where f.session_id = s.id and f.rating = 'down') as feedback_down,
              (select count(*)::int from "ai_outcome_event" o where o.session_id = s.id) as outcome_total,
              (select count(*)::int from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'pdp_click') as outcome_pdp_click,
              (select count(*)::int from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'add_to_cart') as outcome_add_to_cart,
              (select count(*)::int from "ai_outcome_event" o where o.session_id = s.id and o.event_type = 'purchase') as outcome_purchase
         from "ai_session" s
         ${where}
        order by s.last_activity_at desc, s.created_at desc
        limit ? offset ?`,
      [...params, limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "ai_session" s ${where}`, params)
  );
  return {
    sessions: rows.map(serializeSessionRow),
    count: Number(countRows[0]?.count ?? 0),
    limit,
    offset,
  };
}

function serializeTurn(row: any) {
  return {
    id: String(row.id),
    session_id: String(row.session_id),
    turn_index: Number(row.turn_index),
    user_message_redacted: safeRedact(row.user_message_redacted),
    assistant_message_redacted: safeRedact(row.assistant_message_redacted),
    extracted_constraints: isRecord(row.extracted_constraints)
      ? row.extracted_constraints
      : {},
    filters_applied: isRecord(row.filters_applied) ? row.filters_applied : {},
    candidate_count: Number(row.candidate_count ?? 0),
    candidates: Array.isArray(row.candidates) ? row.candidates : [],
    top_product_ids: Array.isArray(row.top_product_ids)
      ? row.top_product_ids.map(String)
      : [],
    prompt_version: String(row.prompt_version ?? "v1"),
    model_id: String(row.model_id ?? ""),
    fallback_level: Number(row.fallback_level ?? 0),
    latency_ms: Number(row.latency_ms ?? 0),
    first_token_ms:
      row.first_token_ms === null || row.first_token_ms === undefined
        ? null
        : Number(row.first_token_ms),
    tokens_in: Number(row.tokens_in ?? 0),
    tokens_out: Number(row.tokens_out ?? 0),
    estimated_cost_usd_micros: Number(row.estimated_cost_usd_micros ?? 0),
    error_code: row.error_code ?? null,
    guardrail_flags: Array.isArray(row.guardrail_flags)
      ? row.guardrail_flags.map(String)
      : [],
    created_at: iso(row.created_at),
  };
}

export async function getAiSessionDetail(container: MedusaContainer, sessionId: string) {
  const pg = getPg(container);
  const sessionRow = rowsOf<any>(
    await pg.raw(`select * from "ai_session" where id = ? and deleted_at is null limit 1`, [
      sessionId,
    ])
  )[0];
  if (!sessionRow) return null;

  const [turnRows, messageRows, feedbackRows, outcomeRows] = await Promise.all([
    pg.raw(
      `select * from "ai_turn" where session_id = ? order by turn_index asc, created_at asc`,
      [sessionId]
    ),
    pg.raw(`select * from "ai_message" where session_id = ? order by created_at asc`, [
      sessionId,
    ]),
    pg.raw(`select * from "ai_feedback" where session_id = ? order by created_at asc`, [
      sessionId,
    ]),
    pg.raw(`select * from "ai_outcome_event" where session_id = ? order by created_at asc`, [
      sessionId,
    ]),
  ]);

  const turns = rowsOf<any>(turnRows).map(serializeTurn);
  const messages = rowsOf<any>(messageRows).map((row) => ({
    id: String(row.id),
    turn_id: row.turn_id ?? null,
    role: String(row.role),
    content_redacted: safeRedact(row.content_redacted),
    created_at: iso(row.created_at),
  }));
  const feedback = rowsOf<any>(feedbackRows).map((row) => ({
    id: String(row.id),
    turn_id: row.turn_id ?? null,
    product_id: row.product_id ?? null,
    rating: String(row.rating),
    reason_codes: Array.isArray(row.reason_codes) ? row.reason_codes.map(String) : [],
    comment_redacted: safeRedact(row.comment_redacted ?? ""),
    created_at: iso(row.created_at),
  }));
  const outcomes = rowsOf<any>(outcomeRows).map((row) => ({
    id: String(row.id),
    turn_id: row.turn_id ?? null,
    product_id: row.product_id ?? null,
    event_type: String(row.event_type),
    cart_id: row.cart_id ?? null,
    order_id: row.order_id ?? null,
    metadata: isRecord(row.metadata) ? row.metadata : {},
    created_at: iso(row.created_at),
  }));
  const prompt =
    sessionRow.prompt_version
      ? await loadPromptVersion(pg, String(sessionRow.prompt_version))
      : null;

  return {
    session: {
      ...serializeSessionRow({
        ...sessionRow,
        turn_count: turns.length,
        feedback_total: feedback.length,
        feedback_up: feedback.filter((f) => f.rating === "up").length,
        feedback_down: feedback.filter((f) => f.rating === "down").length,
        outcome_total: outcomes.length,
        outcome_pdp_click: outcomes.filter((o) => o.event_type === "pdp_click").length,
        outcome_add_to_cart: outcomes.filter((o) => o.event_type === "add_to_cart").length,
        outcome_purchase: outcomes.filter((o) => o.event_type === "purchase").length,
      }),
    },
    turns,
    messages,
    feedback,
    outcomes,
    prompt_version_detail: prompt
      ? {
          version: prompt.version,
          label: prompt.label,
          system_prompt: prompt.system_prompt,
          config: prompt.config ?? {},
        }
      : null,
  };
}

// ---------------------------------------------------------------------------
// Metrics + usage
// ---------------------------------------------------------------------------

export async function getAiMetrics(container: MedusaContainer, range: { from: Date; to: Date }) {
  const pg = getPg(container);
  const { from, to } = range;
  const [sessionRows, turnRows, feedbackRows, outcomeRows] = await Promise.all([
    pg.raw(
      `select count(*)::int as sessions,
              coalesce(sum(total_turns), 0)::int as total_turns,
              coalesce(sum(total_tokens), 0)::bigint as total_tokens,
              coalesce(sum(estimated_cost_usd_micros), 0)::bigint as total_cost_micros,
              count(*) filter (where fallback_used)::int as fallback_sessions
         from "ai_session"
        where deleted_at is null and created_at >= ? and created_at <= ?`,
      [from, to]
    ),
    pg.raw(
      `select count(*)::int as turns,
              count(distinct session_id)::int as sessions_with_turns,
              count(*) filter (where fallback_level > 0)::int as fallback_turns,
              count(*) filter (where error_code is not null)::int as error_turns,
              count(first_token_ms) filter (where first_token_ms is not null)::int as first_token_samples,
              count(*) filter (where latency_ms > 0)::int as latency_samples,
              percentile_cont(0.5) within group (order by latency_ms) filter (where latency_ms > 0) as p50_latency_ms,
              percentile_cont(0.95) within group (order by latency_ms) filter (where latency_ms > 0) as p95_latency_ms,
              percentile_cont(0.95) within group (order by first_token_ms)
                filter (where first_token_ms is not null and first_token_ms > 0) as p95_first_token_ms,
              coalesce(sum(tokens_in), 0)::bigint as tokens_in,
              coalesce(sum(tokens_out), 0)::bigint as tokens_out,
              coalesce(sum(estimated_cost_usd_micros), 0)::bigint as cost_micros
         from "ai_turn"
        where created_at >= ? and created_at <= ?`,
      [from, to]
    ),
    pg.raw(
      `select count(*)::int as total,
              count(*) filter (where rating = 'up')::int as up,
              count(*) filter (where rating = 'down')::int as down
         from "ai_feedback"
        where created_at >= ? and created_at <= ?`,
      [from, to]
    ),
    pg.raw(
      `select event_type,
              count(*)::int as events,
              count(distinct session_id)::int as sessions
         from "ai_outcome_event"
        where created_at >= ? and created_at <= ?
        group by event_type
        order by event_type asc`,
      [from, to]
    ),
  ]);

  const sessionsRow = rowsOf<any>(sessionRows)[0] ?? {};
  const turnsRow = rowsOf<any>(turnRows)[0] ?? {};
  const feedbackRow = rowsOf<any>(feedbackRows)[0] ?? {};
  const outcomeByType = rowsOf<any>(outcomeRows).map((row) => ({
    event_type: String(row.event_type),
    events: Number(row.events ?? 0),
    sessions: Number(row.sessions ?? 0),
  }));
  const sessions = Number(sessionsRow.sessions ?? 0);
  const turns = Number(turnsRow.turns ?? 0);
  const fallbackSessions = Number(sessionsRow.fallback_sessions ?? 0);
  const fallbackTurns = Number(turnsRow.fallback_turns ?? 0);
  const feedbackTotal = Number(feedbackRow.total ?? 0);
  const feedbackUp = Number(feedbackRow.up ?? 0);
  const feedbackDown = Number(feedbackRow.down ?? 0);
  const purchaseSessions =
    outcomeByType.find((entry) => entry.event_type === "purchase")?.sessions ?? 0;
  const cartSessions =
    outcomeByType.find((entry) => entry.event_type === "add_to_cart")?.sessions ?? 0;
  const tokens = Number(sessionsRow.total_tokens ?? 0) || Number(turnsRow.tokens_in ?? 0) + Number(turnsRow.tokens_out ?? 0);
  const costMicros =
    Number(turnsRow.cost_micros ?? 0) || Number(sessionsRow.total_cost_micros ?? 0);
  const periodDays = Math.max(
    1,
    Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000))
  );
  const latencySamples = Number(turnsRow.latency_samples ?? 0);
  const firstTokenSamples = Number(turnsRow.first_token_samples ?? 0);

  return {
    period: { from: from.toISOString(), to: to.toISOString(), days: periodDays },
    consults: {
      sessions,
      sessions_with_turns: Number(turnsRow.sessions_with_turns ?? 0),
      turns,
    },
    fallback: {
      sessions: fallbackSessions,
      rate: ratio(fallbackSessions, sessions),
      turns: fallbackTurns,
      turn_rate: ratio(fallbackTurns, turns),
      error_turns: Number(turnsRow.error_turns ?? 0),
    },
    latency: {
      p50_ms: roundMs(turnsRow.p50_latency_ms),
      p95_ms: roundMs(turnsRow.p95_latency_ms),
      p95_first_token_ms: roundMs(turnsRow.p95_first_token_ms),
      samples: latencySamples,
      first_token_samples: firstTokenSamples,
    },
    feedback: {
      total: feedbackTotal,
      up: feedbackUp,
      down: feedbackDown,
      positive_ratio: ratio(feedbackUp, feedbackTotal),
      feedback_rate: ratio(feedbackTotal, sessions),
    },
    cost: {
      tokens,
      tokens_in: Number(turnsRow.tokens_in ?? 0),
      tokens_out: Number(turnsRow.tokens_out ?? 0),
      estimated_cost_usd_micros: costMicros,
      cost_per_day_usd_micros: Math.round(costMicros / periodDays),
      cost_per_consult_usd_micros: sessions > 0 ? Math.round(costMicros / sessions) : 0,
    },
    outcomes: {
      by_type: outcomeByType,
      add_to_cart_sessions: cartSessions,
      purchase_sessions: purchaseSessions,
      add_to_cart_rate: ratio(cartSessions, sessions),
      purchase_rate: ratio(purchaseSessions, sessions),
    },
    conversion: {
      consult_to_purchase: ratio(purchaseSessions, sessions),
      consult_to_cart: ratio(cartSessions, sessions),
    },
  };
}

export async function getAiUsage(
  container: MedusaContainer,
  range: { from: Date; to: Date }
) {
  const pg = getPg(container);
  const fromDay = istDay(range.from);
  const toDay = istDay(range.to);
  const rows = rowsOf<any>(
    await pg.raw(
      `select to_char(day, 'YYYY-MM-DD') as day, requests, tokens,
              estimated_cost_usd_micros, fallback_count, error_count
         from "ai_usage_daily"
        where day >= ?::date and day <= ?::date
        order by day asc`,
      [fromDay, toDay]
    )
  );
  const days = rows.map((row) => ({
    day: String(row.day),
    requests: Number(row.requests ?? 0),
    tokens: Number(row.tokens ?? 0),
    estimated_cost_usd_micros: Number(row.estimated_cost_usd_micros ?? 0),
    fallback_count: Number(row.fallback_count ?? 0),
    error_count: Number(row.error_count ?? 0),
  }));
  const totals = days.reduce(
    (acc, entry) => ({
      days: acc.days + 1,
      requests: acc.requests + entry.requests,
      tokens: acc.tokens + entry.tokens,
      estimated_cost_usd_micros: acc.estimated_cost_usd_micros + entry.estimated_cost_usd_micros,
      fallback_count: acc.fallback_count + entry.fallback_count,
      error_count: acc.error_count + entry.error_count,
    }),
    { days: 0, requests: 0, tokens: 0, estimated_cost_usd_micros: 0, fallback_count: 0, error_count: 0 }
  );
  const today = rows.find((row) => row.day === istDay(new Date())) ?? null;
  return {
    period: { from: fromDay, to: toDay },
    today: today
      ? {
          day: String(today.day),
          requests: Number(today.requests ?? 0),
          tokens: Number(today.tokens ?? 0),
          estimated_cost_usd_micros: Number(today.estimated_cost_usd_micros ?? 0),
          fallback_count: Number(today.fallback_count ?? 0),
          error_count: Number(today.error_count ?? 0),
        }
      : {
          day: istDay(new Date()),
          requests: 0,
          tokens: 0,
          estimated_cost_usd_micros: 0,
          fallback_count: 0,
          error_count: 0,
        },
    days,
    totals,
  };
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export type AdminAiConfig = AiConfig & { active_prompt_version: string };

export function adminConfigFrom(loaded: AdminAiConfig): AdminAiConfig {
  return {
    kill_switch: loaded.kill_switch,
    primary_model: loaded.primary_model,
    fallback_model: loaded.fallback_model,
    prompt_version: loaded.prompt_version,
    active_prompt_version: loaded.active_prompt_version,
    daily_token_cap: loaded.daily_token_cap,
    daily_cost_cap_usd_micros: loaded.daily_cost_cap_usd_micros,
    candidate_pool_limit: loaded.candidate_pool_limit,
    top_n: loaded.top_n,
  };
}

export async function getAiAdminConfig(container: MedusaContainer): Promise<AdminAiConfig> {
  const loaded = await loadAiConfig(getPg(container));
  return adminConfigFrom(loaded);
}

export async function updateAiAdminConfig(
  container: MedusaContainer,
  body: Record<string, unknown>,
  actorUserId: string | null
): Promise<{
  before: AdminAiConfig;
  after: AdminAiConfig;
  kill_switch_changed: boolean;
  model_changed: boolean;
}> {
  const pg = getPg(container);
  const before = await getAiAdminConfig(container);
  const allowed = new Set([
    "kill_switch",
    "primary_model",
    "fallback_model",
    "daily_token_cap",
    "daily_cost_cap_usd_micros",
    "candidate_pool_limit",
    "top_n",
    "active_prompt_version",
    "confirm",
  ]);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw new CheckoutError("VALIDATION_ERROR", `Unknown field "${key}".`, { field: key });
    }
  }
  const updates: Array<[string, unknown]> = [];

  if (body.kill_switch !== undefined) {
    if (typeof body.kill_switch !== "boolean") {
      throw new CheckoutError("VALIDATION_ERROR", "kill_switch must be a boolean.", {
        field: "kill_switch",
      });
    }
    updates.push(["kill_switch", body.kill_switch]);
  }
  for (const field of ["primary_model", "fallback_model"] as const) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== "string" || !String(body[field]).trim()) {
        throw new CheckoutError("VALIDATION_ERROR", `${field} must be a non-empty string.`, {
          field,
        });
      }
      const value = String(body[field]).trim();
      if (value.length > 160) {
        throw new CheckoutError("VALIDATION_ERROR", `${field} is too long.`, { field });
      }
      updates.push([field, value]);
    }
  }
  for (const field of ["daily_token_cap", "daily_cost_cap_usd_micros"] as const) {
    if (body[field] !== undefined) {
      const value = Number(body[field]);
      if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) {
        throw new CheckoutError("VALIDATION_ERROR", `${field} must be a non-negative integer.`, {
          field,
        });
      }
      updates.push([field, value]);
    }
  }
  if (body.candidate_pool_limit !== undefined) {
    const value = Number(body.candidate_pool_limit);
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > 20) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "candidate_pool_limit must be an integer between 1 and 20.",
        { field: "candidate_pool_limit" }
      );
    }
    updates.push(["candidate_pool_limit", value]);
  }
  if (body.top_n !== undefined) {
    const value = Number(body.top_n);
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 1 || value > 3) {
      throw new CheckoutError("VALIDATION_ERROR", "top_n must be an integer between 1 and 3.", {
        field: "top_n",
      });
    }
    updates.push(["top_n", value]);
  }
  if (body.active_prompt_version !== undefined) {
    if (typeof body.active_prompt_version !== "string" || !body.active_prompt_version.trim()) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "active_prompt_version must be a non-empty string.",
        { field: "active_prompt_version" }
      );
    }
    const version = body.active_prompt_version.trim();
    const exists = rowsOf<{ version: string }>(
      await pg.raw(`select version from "ai_prompt_version" where version = ? limit 1`, [version])
    );
    if (!exists[0]) {
      throw new CheckoutError("VALIDATION_ERROR", `Prompt version "${version}" does not exist.`, {
        field: "active_prompt_version",
        reason: "prompt_version_not_found",
      });
    }
    updates.push(["active_prompt_version", version]);
  }

  if (updates.length === 0) {
    throw new CheckoutError("VALIDATION_ERROR", "Provide at least one config field to update.");
  }

  const killSwitchChanged = updates.some(
    ([key, value]) => key === "kill_switch" && Boolean(value) !== before.kill_switch
  );
  const modelChanged = updates.some(
    ([key, value]) =>
      (key === "primary_model" && String(value) !== before.primary_model) ||
      (key === "fallback_model" && String(value) !== before.fallback_model)
  );
  if ((killSwitchChanged || modelChanged) && body.confirm !== true) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "Changing the kill switch or model requires confirm: true.",
      { field: "confirm", reason: "confirmation_required" }
    );
  }

  await pg.transaction(async (trx: any) => {
    for (const [key, value] of updates) {
      await trx.raw(
        `insert into "ai_config" ("key", "value", "updated_by", "updated_at")
         values (?, ?::jsonb, ?, now())
         on conflict ("key") do update
           set "value" = excluded."value",
               "updated_by" = excluded."updated_by",
               "updated_at" = now()`,
        [key, JSON.stringify(value), actorUserId]
      );
      if (key === "active_prompt_version") {
        await trx.raw(`update "ai_prompt_version" set "is_active" = ("version" = ?)`, [value]);
      }
    }
  });

  const after = await getAiAdminConfig(container);
  return { before, after, kill_switch_changed: killSwitchChanged, model_changed: modelChanged };
}

// ---------------------------------------------------------------------------
// Prompt versions
// ---------------------------------------------------------------------------

function serializePromptVersion(row: any) {
  return {
    version: String(row.version),
    label: String(row.label ?? ""),
    system_prompt: String(row.system_prompt ?? ""),
    config: isRecord(row.config) ? row.config : {},
    is_active: Boolean(row.is_active),
    created_by: row.created_by ?? null,
    created_at: iso(row.created_at),
  };
}

export async function listPromptVersions(container: MedusaContainer) {
  const pg = getPg(container);
  const rows = rowsOf<any>(
    await pg.raw(`select * from "ai_prompt_version" order by created_at desc, version desc`)
  );
  return rows.map(serializePromptVersion);
}

export async function createPromptVersion(
  container: MedusaContainer,
  body: Record<string, unknown>,
  actorUserId: string | null
) {
  const pg = getPg(container);
  const rawVersion = typeof body.version === "string" ? body.version.trim() : "";
  if (!rawVersion || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/.test(rawVersion)) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "version must be 1-40 letters, digits, dots, underscores or hyphens.",
      { field: "version" }
    );
  }
  const systemPrompt = typeof body.system_prompt === "string" ? body.system_prompt.trim() : "";
  if (!systemPrompt) {
    throw new CheckoutError("VALIDATION_ERROR", "system_prompt is required.", {
      field: "system_prompt",
    });
  }
  if (systemPrompt.length > 60_000) {
    throw new CheckoutError("VALIDATION_ERROR", "system_prompt is too long.", {
      field: "system_prompt",
    });
  }
  const label = typeof body.label === "string" ? body.label.trim().slice(0, 160) : "";
  const config = body.config === undefined ? {} : body.config;
  if (!isRecord(config)) {
    throw new CheckoutError("VALIDATION_ERROR", "config must be an object.", { field: "config" });
  }
  const existing = rowsOf<{ version: string }>(
    await pg.raw(`select version from "ai_prompt_version" where version = ? limit 1`, [
      rawVersion,
    ])
  );
  if (existing[0]) {
    throw new CheckoutError("CONFLICT", `Prompt version ${rawVersion} already exists.`, {
      reason: "prompt_version_exists",
      version: rawVersion,
    });
  }
  const rows = rowsOf<any>(
    await pg.raw(
      `insert into "ai_prompt_version"
         (version, label, system_prompt, config, is_active, created_by, created_at)
       values (?, ?, ?, ?::jsonb, false, ?, now())
       returning *`,
      [rawVersion, label, systemPrompt, JSON.stringify(config), actorUserId]
    )
  );
  return serializePromptVersion(rows[0]);
}

export async function activatePromptVersion(
  container: MedusaContainer,
  rawVersion: string,
  actorUserId: string | null
): Promise<{ before: AdminAiConfig; after: AdminAiConfig; prompt: ReturnType<typeof serializePromptVersion> }> {
  const pg = getPg(container);
  const version = String(rawVersion ?? "").trim();
  const before = await getAiAdminConfig(container);
  const promptRows = rowsOf<any>(
    await pg.raw(`select * from "ai_prompt_version" where version = ? limit 1`, [version])
  );
  if (!promptRows[0]) {
    throw new CheckoutError("NOT_FOUND", "Prompt version not found.");
  }
  await pg.transaction(async (trx: any) => {
    await trx.raw(`update "ai_prompt_version" set "is_active" = ("version" = ?)`, [version]);
    await trx.raw(
      `insert into "ai_config" ("key", "value", "updated_by", "updated_at")
       values ('active_prompt_version', ?::jsonb, ?, now())
       on conflict ("key") do update
         set "value" = excluded."value",
             "updated_by" = excluded."updated_by",
             "updated_at" = now()`,
      [JSON.stringify(version), actorUserId]
    );
  });
  const after = await getAiAdminConfig(container);
  const updatedPrompt = rowsOf<any>(
    await pg.raw(`select * from "ai_prompt_version" where version = ? limit 1`, [version])
  )[0];
  return {
    before,
    after,
    prompt: serializePromptVersion(updatedPrompt ?? promptRows[0]),
  };
}

// ---------------------------------------------------------------------------
// Eval cases
// ---------------------------------------------------------------------------

function serializeEvalCase(row: any) {
  return {
    id: String(row.id),
    source_session_id: row.source_session_id ?? null,
    source_turn_id: row.source_turn_id ?? null,
    query: safeRedact(row.query ?? ""),
    requirements: isRecord(row.requirements) ? row.requirements : {},
    expected_constraints: isRecord(row.expected_constraints) ? row.expected_constraints : {},
    expected_product_ids: Array.isArray(row.expected_product_ids)
      ? row.expected_product_ids.map(String)
      : [],
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    status: String(row.status ?? "candidate"),
    dataset_version: row.dataset_version ?? null,
    created_by: row.created_by ?? null,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function validateStringArray(
  value: unknown,
  field: string,
  maxItems: number,
  maxLength: number
): string[] {
  if (!Array.isArray(value)) {
    throw new CheckoutError("VALIDATION_ERROR", `${field} must be an array of strings.`, {
      field,
    });
  }
  if (value.length > maxItems) {
    throw new CheckoutError("VALIDATION_ERROR", `${field} may contain at most ${maxItems} items.`, {
      field,
    });
  }
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      throw new CheckoutError("VALIDATION_ERROR", `${field} must contain only strings.`, {
        field,
      });
    }
    const clean = entry.trim();
    if (!clean) continue;
    if (clean.length > maxLength) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        `${field} entries must be ${maxLength} characters or fewer.`,
        { field }
      );
    }
    if (!out.includes(clean)) out.push(clean);
  }
  return out;
}

export async function listEvalCases(
  container: MedusaContainer,
  filters: { status?: string; tag?: string; dataset_version?: string; limit?: number; offset?: number } = {}
) {
  const pg = getPg(container);
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    clauses.push(`status = ?`);
    params.push(filters.status);
  }
  if (filters.tag) {
    clauses.push(`? = any(tags)`);
    params.push(filters.tag);
  }
  if (filters.dataset_version) {
    clauses.push(`dataset_version = ?`);
    params.push(filters.dataset_version);
  }
  const where = clauses.length ? `where ${clauses.join(" and ")}` : "";
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 50)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  const rows = rowsOf<any>(
    await pg.raw(
      `select * from "ai_eval_case" ${where} order by created_at desc limit ? offset ?`,
      [...params, limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "ai_eval_case" ${where}`, params)
  );
  return {
    cases: rows.map(serializeEvalCase),
    count: Number(countRows[0]?.count ?? 0),
    limit,
    offset,
  };
}

export async function createEvalCase(
  container: MedusaContainer,
  body: Record<string, unknown>,
  actorUserId: string | null
) {
  const pg = getPg(container);
  let sourceSessionId: string | null = null;
  let sourceTurnId: string | null = null;
  let query = "";
  let requirements: Record<string, unknown> = {};
  let expectedProductIds: string[] = [];
  let expectedConstraints: Record<string, unknown> = {};
  let status = "candidate";

  const statusRaw = body.status === undefined ? "candidate" : String(body.status);
  if (!["candidate", "approved", "rejected"].includes(statusRaw)) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "status must be candidate, approved or rejected.",
      { field: "status" }
    );
  }
  status = statusRaw;

  if (body.expected_constraints !== undefined) {
    if (!isRecord(body.expected_constraints)) {
      throw new CheckoutError("VALIDATION_ERROR", "expected_constraints must be an object.", {
        field: "expected_constraints",
      });
    }
    expectedConstraints = body.expected_constraints;
  }
  if (body.expected_product_ids !== undefined) {
    expectedProductIds = validateStringArray(
      body.expected_product_ids,
      "expected_product_ids",
      50,
      120
    );
  }

  const turnId = typeof body.turn_id === "string" ? body.turn_id.trim() : "";
  if (turnId) {
    const turn = rowsOf<any>(
      await pg.raw(`select * from "ai_turn" where id = ? limit 1`, [turnId])
    )[0];
    if (!turn) {
      throw new CheckoutError("NOT_FOUND", "AI turn not found.", { turn_id: turnId });
    }
    sourceTurnId = String(turn.id);
    sourceSessionId = String(turn.session_id);
    query = safeRedact(turn.user_message_redacted).slice(0, 4000);
    const extracted = isRecord(turn.extracted_constraints) ? turn.extracted_constraints : {};
    requirements = {
      extracted_constraints: extracted,
      filters_applied: isRecord(turn.filters_applied) ? turn.filters_applied : {},
    };
    if (expectedProductIds.length === 0 && Array.isArray(turn.top_product_ids)) {
      expectedProductIds = turn.top_product_ids.map(String).slice(0, 20);
    }
  } else {
    if (typeof body.query !== "string" || !body.query.trim()) {
      throw new CheckoutError("VALIDATION_ERROR", "query is required (or provide turn_id).", {
        field: "query",
      });
    }
    query = safeRedact(body.query).slice(0, 4000);
    if (!query) {
      throw new CheckoutError("VALIDATION_ERROR", "query cannot be empty.", { field: "query" });
    }
    if (body.requirements !== undefined) {
      if (!isRecord(body.requirements)) {
        throw new CheckoutError("VALIDATION_ERROR", "requirements must be an object.", {
          field: "requirements",
        });
      }
      requirements = body.requirements;
    }
    if (body.source_session_id !== undefined && typeof body.source_session_id === "string") {
      sourceSessionId = body.source_session_id.trim().slice(0, 120) || null;
    }
  }

  const tags =
    body.tags === undefined ? [] : validateStringArray(body.tags, "tags", 20, 40);
  const datasetVersion =
    typeof body.dataset_version === "string" && body.dataset_version.trim()
      ? body.dataset_version.trim().slice(0, 60)
      : null;

  const id = shortId("aiec");
  const rows = rowsOf<any>(
    await pg.raw(
      `insert into "ai_eval_case"
         (id, source_session_id, source_turn_id, query, requirements,
          expected_constraints, expected_product_ids, tags, status,
          dataset_version, created_by, created_at, updated_at)
       values (?, ?, ?, ?, ?::jsonb, ?::jsonb, ?::text[], ?::text[], ?, ?, ?, now(), now())
       returning *`,
      [
        id,
        sourceSessionId,
        sourceTurnId,
        query,
        JSON.stringify(requirements),
        JSON.stringify(expectedConstraints),
        expectedProductIds,
        tags,
        status,
        datasetVersion,
        actorUserId,
      ]
    )
  );
  return serializeEvalCase(rows[0]);
}

export async function updateEvalCase(
  container: MedusaContainer,
  id: string,
  body: Record<string, unknown>
) {
  const pg = getPg(container);
  const beforeRow = rowsOf<any>(
    await pg.raw(`select * from "ai_eval_case" where id = ? limit 1`, [id])
  )[0];
  if (!beforeRow) throw new CheckoutError("NOT_FOUND", "Eval case not found.");

  const allowed = new Set([
    "status",
    "tags",
    "expected_constraints",
    "expected_product_ids",
    "requirements",
    "query",
    "dataset_version",
  ]);
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) {
      throw new CheckoutError("VALIDATION_ERROR", `Unknown field "${key}".`, { field: key });
    }
  }
  if (body.status !== undefined) {
    const status = String(body.status);
    if (!["candidate", "approved", "rejected"].includes(status)) {
      throw new CheckoutError(
        "VALIDATION_ERROR",
        "status must be candidate, approved or rejected.",
        { field: "status" }
      );
    }
    sets.push(`status = ?`);
    params.push(status);
  }
  if (body.tags !== undefined) {
    sets.push(`tags = ?::text[]`);
    params.push(validateStringArray(body.tags, "tags", 20, 40));
  }
  if (body.expected_constraints !== undefined) {
    if (!isRecord(body.expected_constraints)) {
      throw new CheckoutError("VALIDATION_ERROR", "expected_constraints must be an object.", {
        field: "expected_constraints",
      });
    }
    sets.push(`expected_constraints = ?::jsonb`);
    params.push(JSON.stringify(body.expected_constraints));
  }
  if (body.requirements !== undefined) {
    if (!isRecord(body.requirements)) {
      throw new CheckoutError("VALIDATION_ERROR", "requirements must be an object.", {
        field: "requirements",
      });
    }
    sets.push(`requirements = ?::jsonb`);
    params.push(JSON.stringify(body.requirements));
  }
  if (body.expected_product_ids !== undefined) {
    sets.push(`expected_product_ids = ?::text[]`);
    params.push(validateStringArray(body.expected_product_ids, "expected_product_ids", 50, 120));
  }
  if (body.query !== undefined) {
    if (typeof body.query !== "string" || !body.query.trim()) {
      throw new CheckoutError("VALIDATION_ERROR", "query cannot be empty.", { field: "query" });
    }
    sets.push(`query = ?`);
    params.push(safeRedact(body.query).slice(0, 4000));
  }
  if (body.dataset_version !== undefined) {
    if (body.dataset_version === null) {
      sets.push(`dataset_version = null`);
    } else {
      sets.push(`dataset_version = ?`);
      params.push(String(body.dataset_version).trim().slice(0, 60) || null);
    }
  }
  if (sets.length === 0) {
    throw new CheckoutError("VALIDATION_ERROR", "Provide at least one field to update.");
  }
  sets.push(`updated_at = now()`);
  const updated = rowsOf<any>(
    await pg.raw(
      `update "ai_eval_case" set ${sets.join(", ")} where id = ? returning *`,
      [...params, id]
    )
  );
  return { before: serializeEvalCase(beforeRow), after: serializeEvalCase(updated[0]) };
}

export async function exportEvalCases(
  container: MedusaContainer,
  body: Record<string, unknown>,
  actorUserId: string | null
) {
  const pg = getPg(container);
  const rows = rowsOf<any>(
    await pg.raw(
      `select * from "ai_eval_case" where status = 'approved' order by created_at asc`
    )
  );
  if (rows.length === 0) {
    throw new CheckoutError(
      "UNPROCESSABLE",
      "No approved eval cases to export. Approve at least one case first.",
      { reason: "no_approved_cases" }
    );
  }
  const explicitVersion =
    typeof body.dataset_version === "string" && body.dataset_version.trim()
      ? body.dataset_version.trim()
      : typeof body.version === "string" && body.version.trim()
        ? body.version.trim()
        : "";
  const day = istDay(new Date()).replace(/-/g, "");
  const datasetVersion = explicitVersion
    ? explicitVersion.slice(0, 60)
    : `ds-${day}-${rows.length}`;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,59}$/.test(datasetVersion)) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "dataset_version must be 1-60 letters, digits, dots, underscores or hyphens.",
      { field: "dataset_version" }
    );
  }

  const lines = rows.map((row) => {
    const item = serializeEvalCase(row);
    return JSON.stringify({
      id: item.id,
      query: safeRedact(item.query),
      requirements: item.requirements,
      expected_constraints: item.expected_constraints,
      expected_product_ids: item.expected_product_ids,
      tags: item.tags,
      dataset_version: datasetVersion,
      source: item.source_turn_id ? "turn" : "manual",
    });
  });
  const jsonl = `${lines.join("\n")}\n`;

  await pg.raw(
    `update "ai_eval_case" set dataset_version = ?, updated_at = now()
      where status = 'approved'`,
    [datasetVersion]
  );

  const objectKey = `ai/evals/${datasetVersion}.jsonl`;
  let stored = false;
  let url: string | null = null;
  let failure: string | null = null;
  if (getR2Config()) {
    try {
      await putR2Object(objectKey, Buffer.from(jsonl, "utf8"), "application/jsonl");
      stored = true;
      const signed = presignR2Get(objectKey, 900);
      url = signed.url;
    } catch (error) {
      failure = error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200);
    }
  } else {
    failure = "R2_NOT_CONFIGURED";
  }

  return {
    dataset_version: datasetVersion,
    count: rows.length,
    object_key: objectKey,
    stored,
    url,
    size_bytes: Buffer.byteLength(jsonl, "utf8"),
    ...(stored ? {} : { jsonl }),
    exported_by: actorUserId,
    ...(failure ? { warning: failure } : {}),
  };
}

// ---------------------------------------------------------------------------
// Eval runs
// ---------------------------------------------------------------------------

function serializeEvalRun(row: any) {
  return {
    id: String(row.id),
    label: String(row.label ?? ""),
    git_sha: String(row.git_sha ?? ""),
    prompt_version: String(row.prompt_version ?? ""),
    model_id: String(row.model_id ?? ""),
    dataset_version: String(row.dataset_version ?? ""),
    metrics: isRecord(row.metrics) ? row.metrics : {},
    passed: Boolean(row.passed),
    started_at: iso(row.started_at),
    finished_at: iso(row.finished_at),
    created_by: row.created_by ?? null,
  };
}

export async function listEvalRuns(
  container: MedusaContainer,
  filters: { limit?: number; offset?: number } = {}
) {
  const pg = getPg(container);
  const limit = Math.min(100, Math.max(1, Math.floor(Number(filters.limit) || 25)));
  const offset = Math.max(0, Math.floor(Number(filters.offset) || 0));
  const rows = rowsOf<any>(
    await pg.raw(
      `select * from "ai_eval_run" order by started_at desc limit ? offset ?`,
      [limit, offset]
    )
  );
  const countRows = rowsOf<{ count: number }>(
    await pg.raw(`select count(*)::int as count from "ai_eval_run"`)
  );
  return {
    runs: rows.map(serializeEvalRun),
    count: Number(countRows[0]?.count ?? 0),
    limit,
    offset,
  };
}

export async function getEvalRun(container: MedusaContainer, id: string) {
  const pg = getPg(container);
  const rows = rowsOf<any>(
    await pg.raw(`select * from "ai_eval_run" where id = ? limit 1`, [id])
  );
  if (!rows[0]) return null;
  return serializeEvalRun(rows[0]);
}

function numericMetrics(metrics: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(metrics)) return out;
  for (const [key, value] of Object.entries(metrics)) {
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

export async function compareEvalRuns(container: MedusaContainer, rawIds: string) {
  const pg = getPg(container);
  const ids = String(rawIds ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(ids));
  if (unique.length < 2 || unique.length > 5) {
    throw new CheckoutError(
      "VALIDATION_ERROR",
      "Provide between 2 and 5 comma-separated eval run ids (ids=a,b).",
      { field: "ids" }
    );
  }
  const rows = rowsOf<any>(
    await pg.raw(`select * from "ai_eval_run" where id = any(?::text[])`, [unique])
  );
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const missing = unique.filter((id) => !byId.has(id));
  if (missing.length > 0) {
    throw new CheckoutError("NOT_FOUND", "One or more eval runs were not found.", {
      missing_ids: missing,
    });
  }
  const runs = unique.map((id) => serializeEvalRun(byId.get(id)));
  const baseline = runs[0];
  const baselineMetrics = numericMetrics(baseline.metrics);
  const comparisons = runs.map((run) => {
    const metrics = numericMetrics(run.metrics);
    const deltas: Record<string, number> = {};
    for (const key of new Set([...Object.keys(baselineMetrics), ...Object.keys(metrics)])) {
      if (key in baselineMetrics || key in metrics) {
        deltas[key] =
          Math.round((((metrics[key] ?? 0) as number) - ((baselineMetrics[key] ?? 0) as number)) * 10000) /
          10000;
      }
    }
    return {
      id: run.id,
      label: run.label,
      prompt_version: run.prompt_version,
      model_id: run.model_id,
      dataset_version: run.dataset_version,
      passed: run.passed,
      is_baseline: run.id === baseline.id,
      metrics: run.metrics,
      deltas_vs_baseline: run.id === baseline.id ? {} : deltas,
    };
  });
  return {
    baseline_id: baseline.id,
    ids: unique,
    runs,
    comparisons,
  };
}

export { DEFAULT_AI_CONFIG };
