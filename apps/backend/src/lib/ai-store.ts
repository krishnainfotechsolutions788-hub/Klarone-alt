import { createHash, randomUUID } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  AI_OUTCOME_EVENT_TYPES,
  DEFAULT_AI_CONFIG,
  EMPTY_AI_CONSTRAINTS,
  aiConstraintsSchema,
  defaultAiDiscoveryState,
  redactPii,
  type AiConfig,
  type AiConstraints,
  type AiDiscoveryState,
  type AiPromptPayload,
  type AiSessionContext,
  type AiUsageToday,
  type AiDiscoveryState as DiscoveryState,
} from "@klarone/shared";
import { getPg, rowsOf } from "./pg";
import { AI_PROMPT_V1 } from "./ai-prompt";

function shortId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

/** IST day (`YYYY-MM-DD`) used for `ai_usage_daily` primary key. */
export function istDay(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

/** Hashes the rotating anonymous cookie id before storage (`AI_SPEC.md` §10.2). */
export function hashAnonUserId(raw: string): string {
  const value = String(raw ?? "").trim();
  return `anon_${createHash("sha256").update(value).digest("hex").slice(0, 32)}`;
}

function unwrapConfigValue(value: unknown): unknown {
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value as Record<string, unknown>).length === 1 &&
    "value" in (value as Record<string, unknown>)
  ) {
    return (value as Record<string, unknown>).value;
  }
  return value;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return value.toLowerCase() === "true";
  if (typeof value === "number") return value !== 0;
  return fallback;
}

function asPositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
}

export async function loadAiConfig(
  pg: any
): Promise<AiConfig & { active_prompt_version: string }> {
  const config: AiConfig = { ...DEFAULT_AI_CONFIG };
  let activePromptVersion = DEFAULT_AI_CONFIG.prompt_version;
  try {
    const rows = rowsOf<{ key: string; value: unknown }>(
      await pg.raw(`select "key", "value" from "ai_config"`)
    );
    const map = new Map<string, unknown>();
    for (const row of rows) map.set(String(row.key), unwrapConfigValue(row.value));
    if (map.has("kill_switch")) {
      config.kill_switch = asBoolean(map.get("kill_switch"), config.kill_switch);
    }
    for (const key of ["primary_model", "fallback_model"] as const) {
      const value = map.get(key);
      if (typeof value === "string" && value.trim()) config[key] = value.trim();
    }
    if (map.has("daily_token_cap")) {
      config.daily_token_cap = asPositiveInt(map.get("daily_token_cap"), config.daily_token_cap);
    }
    if (map.has("daily_cost_cap_usd_micros")) {
      config.daily_cost_cap_usd_micros = asPositiveInt(
        map.get("daily_cost_cap_usd_micros"),
        config.daily_cost_cap_usd_micros
      );
    }
    if (map.has("candidate_pool_limit")) {
      config.candidate_pool_limit = Math.max(
        1,
        Math.min(20, asPositiveInt(map.get("candidate_pool_limit"), config.candidate_pool_limit))
      );
    }
    if (map.has("top_n")) {
      config.top_n = Math.max(1, Math.min(3, asPositiveInt(map.get("top_n"), config.top_n)));
    }
    const configuredVersion =
      typeof map.get("active_prompt_version") === "string"
        ? String(map.get("active_prompt_version")).trim()
        : typeof map.get("prompt_version") === "string"
          ? String(map.get("prompt_version")).trim()
          : "";
    if (configuredVersion) activePromptVersion = configuredVersion;
  } catch (error) {
    console.warn("[ai] could not read ai_config, using defaults", error);
  }

  try {
    const activeRows = rowsOf<{ version: string }>(
      await pg.raw(
        `select "version" from "ai_prompt_version" where "is_active" = true order by "created_at" desc limit 1`
      )
    );
    if (activeRows.length > 0 && activeRows[0].version) {
      activePromptVersion = String(activeRows[0].version);
    }
  } catch {
    // prompt table may not exist in a fresh database before migration
  }

  config.prompt_version = activePromptVersion;
  return { ...config, active_prompt_version: activePromptVersion };
}

export async function loadPromptVersion(
  pg: any,
  version?: string | null
): Promise<AiPromptPayload | null> {
  try {
    const rows = version
      ? rowsOf<any>(
          await pg.raw(`select * from "ai_prompt_version" where "version" = ? limit 1`, [version])
        )
      : rowsOf<any>(
          await pg.raw(
            `select * from "ai_prompt_version" where "is_active" = true order by "created_at" desc limit 1`
          )
        );
    const row = rows[0];
    if (!row) return null;
    const config =
      row.config && typeof row.config === "object" && !Array.isArray(row.config)
        ? row.config
        : {};
    return {
      version: String(row.version),
      label: String(row.label ?? ""),
      system_prompt: String(row.system_prompt ?? ""),
      config,
    };
  } catch {
    return null;
  }
}

export async function getUsageToday(pg: any, day = istDay()): Promise<AiUsageToday> {
  const rows = rowsOf<any>(
    await pg.raw(`select * from "ai_usage_daily" where "day" = ?::date limit 1`, [day])
  );
  const row = rows[0];
  return {
    day,
    requests: Number(row?.requests ?? 0),
    tokens: Number(row?.tokens ?? 0),
    estimated_cost_usd_micros: Number(row?.estimated_cost_usd_micros ?? 0),
    fallback_count: Number(row?.fallback_count ?? 0),
    error_count: Number(row?.error_count ?? 0),
  };
}

export interface CreateSessionInput {
  anon_user_id: string;
  entry_point?: string;
  prompt_version?: string;
  primary_model?: string;
}

export async function createAiSession(
  pg: any,
  input: CreateSessionInput
): Promise<{ session_id: string }> {
  const sessionId = shortId("ais");
  await pg.raw(
    `insert into "ai_session"
       ("id", "anon_user_id", "entry_point", "status", "prompt_version", "primary_model", "last_activity_at")
     values (?, ?, ?, 'active', ?, ?, now())`,
    [
      sessionId,
      hashAnonUserId(input.anon_user_id),
      input.entry_point && input.entry_point.trim() ? input.entry_point.trim() : "direct",
      input.prompt_version && input.prompt_version.trim() ? input.prompt_version.trim() : "v1",
      input.primary_model ?? "",
    ]
  );
  return { session_id: sessionId };
}

export async function sessionExists(pg: any, sessionId: string): Promise<boolean> {
  const rows = rowsOf<any>(
    await pg.raw(
      `select "id" from "ai_session" where "id" = ? and "deleted_at" is null limit 1`,
      [sessionId]
    )
  );
  return rows.length > 0;
}

function extractDiscovery(raw: Record<string, unknown>): AiDiscoveryState {
  const base = defaultAiDiscoveryState();
  const discovery = raw._discovery;
  if (!discovery || typeof discovery !== "object" || Array.isArray(discovery)) return base;
  const record = discovery as Record<string, unknown>;
  return {
    ...base,
    clarification_count: Number.isFinite(Number(record.clarification_count))
      ? Number(record.clarification_count)
      : 0,
    last_question_id:
      typeof record.last_question_id === "string" ? record.last_question_id : null,
    skipped: Boolean(record.skipped),
    not_sure_use_case: Boolean(record.not_sure_use_case),
    assumptions: Array.isArray(record.assumptions)
      ? (record.assumptions as unknown[]).map(String).slice(0, 5)
      : [],
    desk_only: Boolean(record.desk_only),
    travel_daily: Boolean(record.travel_daily),
    travel_not_sure: Boolean(record.travel_not_sure),
    battery_full_day: Boolean(record.battery_full_day),
    battery_not_sure: Boolean(record.battery_not_sure),
    performance_priority: Boolean(record.performance_priority),
    last_top:
      record.last_top && typeof record.last_top === "object"
        ? (record.last_top as DiscoveryState["last_top"])
        : null,
    last_relaxations: Array.isArray(record.last_relaxations)
      ? (record.last_relaxations as AiDiscoveryState["last_relaxations"])
      : [],
    last_failed_constraints: Array.isArray(record.last_failed_constraints)
      ? (record.last_failed_constraints as unknown[]).map(String)
      : [],
  };
}

function constraintsFromRaw(raw: Record<string, unknown>): AiConstraints {
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(EMPTY_AI_CONSTRAINTS)) {
    if (key in raw && raw[key] !== undefined) clean[key] = raw[key];
  }
  const parsed = aiConstraintsSchema.safeParse({ ...EMPTY_AI_CONSTRAINTS, ...clean });
  return parsed.success ? parsed.data : { ...EMPTY_AI_CONSTRAINTS };
}

export async function getAiSessionContext(
  pg: any,
  sessionId: string,
  options: { includeCandidates?: boolean } = {}
): Promise<AiSessionContext | null> {
  const sessionRows = rowsOf<any>(
    await pg.raw(
      `select "id", "entry_point", "status", "prompt_version", "primary_model"
         from "ai_session" where "id" = ? and "deleted_at" is null limit 1`,
      [sessionId]
    )
  );
  const session = sessionRows[0];
  if (!session) return null;

  const turnRows = rowsOf<any>(
    await pg.raw(
      `select * from "ai_turn" where "session_id" = ? order by "turn_index" asc limit 60`,
      [sessionId]
    )
  );
  const last = turnRows.length > 0 ? turnRows[turnRows.length - 1] : null;
  const lastExtracted =
    last?.extracted_constraints &&
    typeof last.extracted_constraints === "object" &&
    !Array.isArray(last.extracted_constraints)
      ? (last.extracted_constraints as Record<string, unknown>)
      : {};
  const constraints = constraintsFromRaw(lastExtracted);
  const discovery = extractDiscovery(lastExtracted);

  const turns = turnRows.map((row) => ({
    id: String(row.id),
    turn_index: Number(row.turn_index),
    user_message_redacted: String(row.user_message_redacted ?? ""),
    assistant_message_redacted: String(row.assistant_message_redacted ?? ""),
    extracted_constraints:
      row.extracted_constraints && typeof row.extracted_constraints === "object"
        ? (row.extracted_constraints as Record<string, unknown>)
        : {},
    filters_applied:
      row.filters_applied && typeof row.filters_applied === "object"
        ? (row.filters_applied as Record<string, unknown>)
        : {},
    top_product_ids: Array.isArray(row.top_product_ids)
      ? (row.top_product_ids as unknown[]).map(String)
      : [],
    candidate_count: Number(row.candidate_count ?? 0),
    model_id: String(row.model_id ?? ""),
    fallback_level: Number(row.fallback_level ?? 0),
    latency_ms: Number(row.latency_ms ?? 0),
    first_token_ms:
      row.first_token_ms === null || row.first_token_ms === undefined
        ? null
        : Number(row.first_token_ms),
    tokens_in: Number(row.tokens_in ?? 0),
    tokens_out: Number(row.tokens_out ?? 0),
    error_code: row.error_code ? String(row.error_code) : null,
    guardrail_flags: Array.isArray(row.guardrail_flags)
      ? (row.guardrail_flags as unknown[]).map(String)
      : [],
    ...(options.includeCandidates
      ? {
          candidates: Array.isArray(row.candidates)
            ? (row.candidates as unknown[]).map((candidate) => {
                const record =
                  candidate && typeof candidate === "object"
                    ? (candidate as Record<string, unknown>)
                    : {};
                return {
                  product_id: String(record.product_id ?? ""),
                  variant_id:
                    record.variant_id !== undefined ? String(record.variant_id) : undefined,
                  rank: Number.isFinite(Number(record.rank)) ? Number(record.rank) : undefined,
                  score: Number.isFinite(Number(record.score)) ? Number(record.score) : undefined,
                  price_paise: Number.isFinite(Number(record.price_paise))
                    ? Number(record.price_paise)
                    : undefined,
                };
              })
            : [],
        }
      : {}),
    created_at:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at ?? ""),
  }));

  const recent_messages: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const turn of turns.slice(-4)) {
    if (turn.user_message_redacted) {
      recent_messages.push({ role: "user", content: turn.user_message_redacted });
    }
    if (turn.assistant_message_redacted) {
      recent_messages.push({ role: "assistant", content: turn.assistant_message_redacted });
    }
  }

  return {
    session_id: String(session.id),
    entry_point: String(session.entry_point ?? "direct"),
    status: String(session.status ?? "active"),
    turn_count: turns.length,
    constraints,
    discovery: {
      clarification_count: discovery.clarification_count,
      last_question_id: discovery.last_question_id,
      skipped: discovery.skipped,
      assumptions: discovery.assumptions,
      desk_only: discovery.desk_only,
      travel_daily: discovery.travel_daily,
      battery_full_day: discovery.battery_full_day,
      last_top_product_id: discovery.last_top?.product_id ?? null,
    },
    recent_messages,
    turns,
  };
}

/** Full discovery state (including last_top / last_relaxations) for orchestrator rebuild. */
export function discoveryFromTurn(
  turn: { extracted_constraints?: Record<string, unknown> } | undefined | null
): AiDiscoveryState {
  if (!turn?.extracted_constraints) return defaultAiDiscoveryState();
  return extractDiscovery(turn.extracted_constraints);
}

export interface LogTurnInput {
  turn_id?: string | null;
  turn_index?: number | null;
  user_message_redacted: string;
  assistant_message_redacted: string;
  extracted_constraints: Record<string, unknown>;
  filters_applied: Record<string, unknown>;
  candidate_count: number;
  candidates: unknown[];
  top_product_ids: string[];
  prompt_version: string;
  model_id: string;
  fallback_level: number;
  latency_ms: number;
  first_token_ms?: number | null;
  tokens_in: number;
  tokens_out: number;
  estimated_cost_usd_micros: number;
  error_code?: string | null;
  guardrail_flags: string[];
}

function safeJson(value: unknown): string {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return "{}";
  }
}

export async function logAiTurn(
  pg: any,
  sessionId: string,
  input: LogTurnInput,
  day = istDay()
): Promise<{ turn_id: string; turn_index: number }> {
  const turnId = input.turn_id && input.turn_id.trim() ? input.turn_id.trim() : shortId("ait");
  return pg.transaction(async (trx: any) => {
    const sessionRows = rowsOf<any>(
      await trx.raw(`select "id" from "ai_session" where "id" = ? for update`, [sessionId])
    );
    if (sessionRows.length === 0) {
      throw new Error("AI session not found");
    }

    const existing = rowsOf<any>(
      await trx.raw(`select "id", "turn_index" from "ai_turn" where "id" = ? limit 1`, [turnId])
    );
    if (existing.length > 0) {
      return {
        turn_id: String(existing[0].id),
        turn_index: Number(existing[0].turn_index),
      };
    }

    const maxRows = rowsOf<any>(
      await trx.raw(`select coalesce(max("turn_index"), 0)::int as "max" from "ai_turn" where "session_id" = ?`, [
        sessionId,
      ])
    );
    const maxIndex = Number(maxRows[0]?.max ?? 0);
    let turnIndex =
      input.turn_index !== null && input.turn_index !== undefined && Number.isFinite(Number(input.turn_index))
        ? Math.max(1, Math.floor(Number(input.turn_index)))
        : maxIndex + 1;
    if (turnIndex <= maxIndex && input.turn_index) {
      // A retry with a new turn_id must not collide with an existing index.
      turnIndex = maxIndex + 1;
    }

    await trx.raw(
      `insert into "ai_turn"
        ("id", "session_id", "turn_index", "user_message_redacted", "assistant_message_redacted",
         "extracted_constraints", "filters_applied", "candidate_count", "candidates", "top_product_ids",
         "prompt_version", "model_id", "fallback_level", "latency_ms", "first_token_ms",
         "tokens_in", "tokens_out", "estimated_cost_usd_micros", "error_code", "guardrail_flags")
       values (?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?, ?::jsonb, ?::text[], ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)`,
      [
        turnId,
        sessionId,
        turnIndex,
        input.user_message_redacted ?? "",
        input.assistant_message_redacted ?? "",
        safeJson(input.extracted_constraints),
        safeJson(input.filters_applied),
        Math.max(0, Math.round(Number(input.candidate_count) || 0)),
        JSON.stringify(input.candidates ?? []),
        input.top_product_ids ?? [],
        input.prompt_version ?? "v1",
        input.model_id ?? "",
        Math.max(0, Math.min(9, Math.round(Number(input.fallback_level) || 0))),
        Math.max(0, Math.round(Number(input.latency_ms) || 0)),
        input.first_token_ms === null || input.first_token_ms === undefined
          ? null
          : Math.max(0, Math.round(Number(input.first_token_ms) || 0)),
        Math.max(0, Math.round(Number(input.tokens_in) || 0)),
        Math.max(0, Math.round(Number(input.tokens_out) || 0)),
        Math.max(0, Math.round(Number(input.estimated_cost_usd_micros) || 0)),
        input.error_code ?? null,
        JSON.stringify(input.guardrail_flags ?? []),
      ]
    );

    const messageInserts: Array<{ role: string; content: string }> = [];
    if (input.user_message_redacted) {
      messageInserts.push({ role: "user", content: input.user_message_redacted });
    }
    if (input.assistant_message_redacted) {
      messageInserts.push({ role: "assistant", content: input.assistant_message_redacted });
    }
    for (const message of messageInserts) {
      await trx.raw(
        `insert into "ai_message" ("id", "session_id", "turn_id", "role", "content_redacted")
         values (?, ?, ?, ?, ?)`,
        [shortId("aim"), sessionId, turnId, message.role, message.content]
      );
    }

    const tokens = Math.max(0, Math.round(Number(input.tokens_in) || 0) + Math.round(Number(input.tokens_out) || 0));
    const cost = Math.max(0, Math.round(Number(input.estimated_cost_usd_micros) || 0));
    await trx.raw(
      `update "ai_session"
          set "total_turns" = "total_turns" + 1,
              "total_tokens" = "total_tokens" + ?,
              "estimated_cost_usd_micros" = "estimated_cost_usd_micros" + ?,
              "fallback_used" = ("fallback_used" or ?),
              "last_activity_at" = now(),
              "updated_at" = now()
        where "id" = ?`,
      [tokens, cost, Number(input.fallback_level) > 0, sessionId]
    );

    await trx.raw(
      `insert into "ai_usage_daily"
         ("day", "requests", "tokens", "estimated_cost_usd_micros", "fallback_count", "error_count")
       values (?::date, 1, ?, ?, ?, ?)
       on conflict ("day") do update
         set "requests" = "ai_usage_daily"."requests" + 1,
             "tokens" = "ai_usage_daily"."tokens" + excluded."tokens",
             "estimated_cost_usd_micros" = "ai_usage_daily"."estimated_cost_usd_micros" + excluded."estimated_cost_usd_micros",
             "fallback_count" = "ai_usage_daily"."fallback_count" + excluded."fallback_count",
             "error_count" = "ai_usage_daily"."error_count" + excluded."error_count"`,
      [day, tokens, cost, Number(input.fallback_level) > 0 ? 1 : 0, input.error_code ? 1 : 0]
    );

    return { turn_id: turnId, turn_index: turnIndex };
  });
}

export interface FeedbackInput {
  turn_id?: string | null;
  product_id?: string | null;
  rating: "up" | "down";
  reason_codes: string[];
  comment?: string | null;
}

export async function recordAiFeedback(
  pg: any,
  sessionId: string,
  input: FeedbackInput
): Promise<{ feedback_id: string }> {
  if (!(await sessionExists(pg, sessionId))) {
    const error = new Error("AI session not found");
    (error as any).type = "not_found";
    throw error;
  }
  const feedbackId = shortId("aif");
  const redactedComment = input.comment ? redactPii(input.comment).text : null;
  await pg.raw(
    `insert into "ai_feedback"
       ("id", "session_id", "turn_id", "product_id", "rating", "reason_codes", "comment_redacted")
     values (?, ?, ?, ?, ?, ?::text[], ?)`,
    [
      feedbackId,
      sessionId,
      input.turn_id ?? null,
      input.product_id ?? null,
      input.rating === "down" ? "down" : "up",
      input.reason_codes ?? [],
      redactedComment,
    ]
  );
  return { feedback_id: feedbackId };
}

export interface OutcomeInput {
  session_id: string;
  turn_id?: string | null;
  product_id?: string | null;
  event_type: string;
  cart_id?: string | null;
  order_id?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordAiOutcome(
  pg: any,
  input: OutcomeInput
): Promise<{ accepted: true; recorded: boolean }> {
  if (!(AI_OUTCOME_EVENT_TYPES as readonly string[]).includes(input.event_type)) {
    return { accepted: true, recorded: false };
  }
  if (!(await sessionExists(pg, input.session_id))) {
    return { accepted: true, recorded: false };
  }
  const metadata = input.metadata && typeof input.metadata === "object" ? input.metadata : {};
  await pg.raw(
    `insert into "ai_outcome_event"
       ("session_id", "turn_id", "product_id", "event_type", "cart_id", "order_id", "metadata")
     values (?, ?, ?, ?, ?, ?, ?::jsonb)`,
    [
      input.session_id,
      input.turn_id ?? null,
      input.product_id ?? null,
      input.event_type,
      input.cart_id ?? null,
      input.order_id ?? null,
      safeJson(metadata),
    ]
  );
  return { accepted: true, recorded: true };
}

/**
 * Server-side purchase attribution (`AI_SPEC.md` §10.3, FR-060). Reads the AI
 * ids copied from cart metadata into order metadata and writes one `purchase`
 * outcome per distinct product, then marks the session converted. Never throws
 * into the checkout path.
 */
export async function recordAiPurchaseOutcome(
  container: MedusaContainer,
  input: { orderId: string; order: any; cartId?: string | null }
): Promise<void> {
  try {
    const metadata =
      input.order?.metadata && typeof input.order.metadata === "object"
        ? (input.order.metadata as Record<string, unknown>)
        : {};
    const sessionId =
      typeof metadata.ai_session_id === "string" ? metadata.ai_session_id.trim() : "";
    const turnId =
      typeof metadata.ai_turn_id === "string" ? metadata.ai_turn_id.trim() : null;
    if (!sessionId) return;
    const pg = getPg(container);
    if (!(await sessionExists(pg, sessionId))) return;
    const already = rowsOf<any>(
      await pg.raw(
        `select "id" from "ai_outcome_event" where "order_id" = ? and "event_type" = 'purchase' limit 1`,
        [input.orderId]
      )
    );
    if (already.length > 0) return;

    const items = Array.isArray(input.order?.items) ? input.order.items : [];
    const productIds = new Set<string>();
    for (const item of items) {
      if (item?.metadata?.klarone_line === "cod_fee") continue;
      const productId = item?.product_id ? String(item.product_id) : "";
      if (productId) productIds.add(productId);
    }
    if (productIds.size === 0) {
      await pg.raw(
        `insert into "ai_outcome_event"
           ("session_id", "turn_id", "product_id", "event_type", "cart_id", "order_id", "metadata")
         values (?, ?, null, 'purchase', ?, ?, ?::jsonb)`,
        [
          sessionId,
          turnId,
          input.cartId ?? null,
          input.orderId,
          safeJson({ source: "order_placed" }),
        ]
      );
    } else {
      for (const productId of productIds) {
        await pg.raw(
          `insert into "ai_outcome_event"
             ("session_id", "turn_id", "product_id", "event_type", "cart_id", "order_id", "metadata")
           values (?, ?, ?, 'purchase', ?, ?, ?::jsonb)`,
          [
            sessionId,
            turnId,
            productId,
            input.cartId ?? null,
            input.orderId,
            safeJson({ source: "order_placed" }),
          ]
        );
      }
    }
    await pg.raw(
      `update "ai_session"
          set "status" = 'converted', "updated_at" = now(), "last_activity_at" = now()
        where "id" = ?`,
      [sessionId]
    );
  } catch (error) {
    console.error("[ai] purchase attribution failed", error);
  }
}

export interface InsertAiEvalRunInput {
  label?: string;
  git_sha?: string;
  prompt_version?: string;
  model_id?: string;
  dataset_version?: string;
  metrics: Record<string, unknown>;
  passed: boolean;
  started_at?: string | null;
  finished_at?: string | null;
  created_by?: string | null;
}

/** Records an eval run summary (`AI_SPEC.md` 12.3) in `ai_eval_run`. */
export async function insertAiEvalRun(
  pg: any,
  input: InsertAiEvalRunInput
): Promise<{ id: string; started_at: string }> {
  const id = shortId("aier");
  const startedAt = input.started_at ? new Date(input.started_at) : new Date();
  const finishedAt = input.finished_at ? new Date(input.finished_at) : new Date();
  await pg.raw(
    `insert into "ai_eval_run"
       ("id", "label", "git_sha", "prompt_version", "model_id", "dataset_version",
        "metrics", "passed", "started_at", "finished_at", "created_by")
     values (?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?, ?)`,
    [
      id,
      String(input.label ?? "").slice(0, 160),
      String(input.git_sha ?? "").slice(0, 80),
      String(input.prompt_version ?? "").slice(0, 40),
      String(input.model_id ?? "").slice(0, 160),
      String(input.dataset_version ?? "").slice(0, 60),
      safeJson(input.metrics ?? {}),
      Boolean(input.passed),
      Number.isNaN(startedAt.getTime()) ? new Date() : startedAt,
      Number.isNaN(finishedAt.getTime()) ? new Date() : finishedAt,
      input.created_by ? String(input.created_by).slice(0, 120) : null,
    ]
  );
  return { id, started_at: startedAt.toISOString() };
}

/** Toggles the AI kill switch (`ai_config.kill_switch`); storefront cache TTL is 5s. */
export async function setAiKillSwitch(
  pg: any,
  enabled: boolean,
  updatedBy = "eval-runner"
): Promise<{ kill_switch: boolean }> {
  await pg.raw(
    `insert into "ai_config" ("key", "value", "updated_by", "updated_at")
     values ('kill_switch', ?::jsonb, ?, now())
     on conflict ("key") do update
       set "value" = excluded."value",
           "updated_by" = excluded."updated_by",
           "updated_at" = now()`,
    [JSON.stringify(Boolean(enabled)), String(updatedBy).slice(0, 120)]
  );
  return { kill_switch: Boolean(enabled) };
}

/** Idempotently seeds the default prompt version + runtime config (called by `seed.ts`). */
export async function seedAiDefaults(container: MedusaContainer): Promise<{
  prompt_seeded: boolean;
  config_keys: number;
}> {
  const pg = getPg(container);
  await pg.raw(
    `insert into "ai_prompt_version"
       ("version", "label", "system_prompt", "config", "is_active", "created_by")
     values (?, ?, ?, ?::jsonb, true, 'seed')
     on conflict ("version") do update
       set "label" = excluded."label",
           "system_prompt" = excluded."system_prompt",
           "config" = excluded."config"`,
    [
      AI_PROMPT_V1.version,
      AI_PROMPT_V1.label,
      AI_PROMPT_V1.system_prompt,
      safeJson(AI_PROMPT_V1.config),
    ]
  );
  await pg.raw(
    `update "ai_prompt_version" set "is_active" = ("version" = ?)`,
    [AI_PROMPT_V1.version]
  );

  const configEntries: Array<[string, unknown]> = [
    ["kill_switch", DEFAULT_AI_CONFIG.kill_switch],
    ["primary_model", DEFAULT_AI_CONFIG.primary_model],
    ["fallback_model", DEFAULT_AI_CONFIG.fallback_model],
    ["active_prompt_version", AI_PROMPT_V1.version],
    ["daily_token_cap", DEFAULT_AI_CONFIG.daily_token_cap],
    ["daily_cost_cap_usd_micros", DEFAULT_AI_CONFIG.daily_cost_cap_usd_micros],
    ["candidate_pool_limit", DEFAULT_AI_CONFIG.candidate_pool_limit],
    ["top_n", DEFAULT_AI_CONFIG.top_n],
  ];
  for (const [key, value] of configEntries) {
    await pg.raw(
      `insert into "ai_config" ("key", "value", "updated_by")
       values (?, ?::jsonb, 'seed')
       on conflict ("key") do nothing`,
      [key, JSON.stringify(value)]
    );
  }
  return { prompt_seeded: true, config_keys: configEntries.length };
}
