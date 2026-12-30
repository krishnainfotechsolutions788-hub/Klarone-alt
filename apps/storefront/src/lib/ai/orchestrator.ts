import "server-only";
import { randomUUID } from "node:crypto";
import {
  AI_EXAMPLE_PROMPTS,
  AI_FALLBACK_NOTICE,
  AI_INJECTION_REFUSAL_MESSAGE,
  AI_KILL_SWITCH_NOTICE,
  AI_OUT_OF_SCOPE_MESSAGE,
  AI_PII_NOTE,
  EMPTY_AI_CONSTRAINTS,
  aiRankingOutputSchema,
  applyRuleIntent,
  buildDeterministicNoMatchMessage,
  buildDeterministicRanking,
  cardFromSelection,
  constraintLabelForFailure,
  defaultAiDiscoveryState,
  describeRequirementChips,
  detectInjectionAttempt,
  estimateAiCostUsdMicros,
  formatInr,
  mergeAiConstraints,
  nextDiscoveryQuestion,
  normalizeConstraints,
  normalizeFollowUpChips,
  parseAiModelRef,
  parseRuleIntent,
  questionUsesJargon,
  readAiDiscoveryState,
  redactPii,
  removeAiConstraintKeys,
  validateRankingOutput,
  type AiCandidate,
  type AiChatRequest,
  type AiConfig,
  type AiConstraints,
  type AiDiscoveryState,
  type AiPromptPayload,
  type AiRankingOutput,
  type AiRecommendationCard,
  type AiRelaxationOption,
  type AiSessionContext,
  type AiStreamEvent,
  type RankedCandidateSelection,
} from "@klarone/shared";
import type { ApiErrorCode } from "@klarone/shared";
import {
  createAiSessionRemote,
  fetchAiCandidates,
  fetchAiConfig,
  fetchAiPrompt,
  fetchAiSessionContext,
  fetchAiUsageToday,
  logAiTurnRemote,
} from "./backend";
import { callGroqJson, parseModelJson, type AiChatMessage } from "./groq";
import {
  bumpAiUsageCounters,
  istDayString,
  readAiUsageCounters,
} from "./limits";

export class AiChatError extends Error {
  status: number;
  code: ApiErrorCode;
  details?: Record<string, unknown>;
  headers?: Record<string, string>;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    options: { details?: Record<string, unknown>; headers?: Record<string, string> } = {}
  ) {
    super(message);
    this.name = "AiChatError";
    this.status = status;
    this.code = code;
    this.details = options.details;
    this.headers = options.headers;
  }
}

type DeterministicReason = "kill_switch" | "fallback";

interface RunCost {
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
  guardrailFlags: string[];
  errorCode: string | null;
  modelRef: string;
}

function emptyRunCost(): RunCost {
  return {
    tokensIn: 0,
    tokensOut: 0,
    costMicros: 0,
    guardrailFlags: [],
    errorCode: null,
    modelRef: "",
  };
}

function addFlag(cost: RunCost, flag: string): void {
  const safe = String(flag).slice(0, 120);
  if (safe && cost.guardrailFlags.length < 16 && !cost.guardrailFlags.includes(safe)) {
    cost.guardrailFlags.push(safe);
  }
}

function addUsage(
  cost: RunCost,
  modelRef: string,
  tokensIn: number,
  tokensOut: number
): void {
  cost.tokensIn += Math.max(0, Math.round(tokensIn));
  cost.tokensOut += Math.max(0, Math.round(tokensOut));
  cost.modelRef = modelRef;
  const { model } = parseAiModelRef(modelRef);
  cost.costMicros += estimateAiCostUsdMicros(model, tokensIn, tokensOut);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function shortId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunkMessage(message: string): string[] {
  const pieces = message.match(/\S+\s*/g) ?? [message];
  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (current && current.length + piece.length > 28) {
      chunks.push(current);
      current = piece;
    } else {
      current += piece;
    }
  }
  if (current) chunks.push(current);
  return chunks.length > 0 ? chunks : [message];
}

// ---------------------------------------------------------------------------
// Extraction / ranking model calls with corrective retry + secondary fallback
// ---------------------------------------------------------------------------

interface ModelChainInput<T> {
  apiKey: string;
  primary: string;
  secondary: string;
  systemPrompt: string;
  userPayload: string;
  temperature: number;
  maxTokens: number;
  reasoningEffort?: "low" | "medium" | "high";
  timeoutPrimary: number;
  timeoutSecondary: number;
  deadline: number;
  parse: (raw: unknown) => { ok: true; value: T } | { ok: false; issues: string[] };
  correctivePrompt: (issues: string[]) => string;
  flagPrefix: string;
}

async function callWithModelChain<T>(
  input: ModelChainInput<T>,
  cost: RunCost
): Promise<{ ok: true; value: T; fallbackLevel: 0 | 1 } | { ok: false }> {
  const chain = [input.primary];
  if (input.secondary && input.secondary !== input.primary) chain.push(input.secondary);

  for (let modelIndex = 0; modelIndex < chain.length; modelIndex += 1) {
    const modelRef = chain[modelIndex];
    const modelLevel: 0 | 1 = modelIndex === 0 ? 0 : 1;
    const timeoutMs = modelIndex === 0 ? input.timeoutPrimary : input.timeoutSecondary;
    let previousContent = "";
    let issues: string[] = [];

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const remaining = input.deadline - performance.now();
      if (remaining < 600) {
        cost.errorCode = "llm_timeout";
        return { ok: false };
      }
      const messages: AiChatMessage[] = [
        { role: "system", content: input.systemPrompt },
        { role: "user", content: input.userPayload },
      ];
      if (attempt === 2) {
        if (previousContent.trim()) {
          messages.push({ role: "assistant", content: previousContent });
        }
        messages.push({
          role: "user",
          content: input.correctivePrompt(issues),
        });
      }
      const res = await callGroqJson({
        apiKey: input.apiKey,
        modelRef,
        messages,
        temperature: input.temperature,
        maxTokens: input.maxTokens,
        reasoningEffort: input.reasoningEffort,
        timeoutMs: Math.max(800, Math.min(timeoutMs, remaining)),
      });
      if (!res.ok) {
        if (process.env.NODE_ENV !== "production" && process.env.AI_DEBUG === "1") {
          console.warn("[ai-debug] provider", modelRef, res.errorKind, res.status ?? "", res.message);
        }
        // Groq's `response_format: json_object` rejects generations that fail
        // JSON validation with HTTP 400 and no usage. Treat it like invalid
        // model output (one corrective retry) rather than a transport failure
        // so the primary still gets its retry before the secondary model.
        const providerJsonFailure =
          res.errorKind === "http" &&
          res.status === 400 &&
          /failed to (?:validate|generate) json/i.test(res.message);
        if (providerJsonFailure) {
          issues = ["invalid_json"];
          addFlag(cost, `${input.flagPrefix}:invalid_json`);
          cost.errorCode = "llm_invalid_output";
          previousContent = "";
          if (attempt < 2) continue;
          break;
        }
        cost.errorCode =
          res.errorKind === "rate_limit"
            ? "llm_rate_limited"
            : res.errorKind === "timeout"
              ? "llm_timeout"
              : res.errorKind === "config"
                ? "llm_config"
                : res.errorKind === "invalid_response"
                  ? "llm_invalid_response"
                  : res.errorKind === "http"
                    ? `llm_http_${res.status ?? 0}`
                    : "llm_network";
        addFlag(cost, `${input.flagPrefix}:${cost.errorCode}`);
        break; // transport/provider failure → next model immediately
      }
      addUsage(cost, modelRef, res.tokensIn, res.tokensOut);
      cost.errorCode = null;
      const parsedJson = parseModelJson(res.content);
      if (parsedJson === null) {
        issues = ["invalid_json"];
        addFlag(cost, `${input.flagPrefix}:invalid_json`);
        cost.errorCode = "llm_invalid_output";
        previousContent = res.content;
        continue;
      }
      const validated = input.parse(parsedJson);
      if (validated.ok) {
        return { ok: true, value: validated.value, fallbackLevel: modelLevel };
      }
      issues = validated.issues.slice(0, 8);
      if (process.env.NODE_ENV !== "production" && process.env.AI_DEBUG === "1") {
        console.warn(
          "[ai-debug] validation",
          modelRef,
          JSON.stringify(issues),
          res.content.slice(0, 4000)
        );
      }
      for (const issue of issues) addFlag(cost, `${input.flagPrefix}:${issue}`);
      cost.errorCode = "llm_invalid_output";
      previousContent = res.content;
    }
    if (modelIndex === 0 && chain.length > 1) {
      // primary failed → try secondary at fallback level 1
      addFlag(cost, "fallback:secondary_model");
    }
  }
  return { ok: false };
}

interface ExtractionValue {
  constraints: AiConstraints;
  needsClarification: boolean;
  clarifyingQuestion: string | null;
  outOfScope: boolean;
  assumptions: string[];
}

function buildProtectivePatch(
  prior: AiConstraints,
  rawConstraints: Record<string, unknown>
): Partial<AiConstraints> {
  const patch: Record<string, unknown> = {};
  const priorRecord = prior as unknown as Record<string, unknown>;
  for (const key of Object.keys(EMPTY_AI_CONSTRAINTS)) {
    if (!(key in rawConstraints)) continue;
    const value = rawConstraints[key];
    if (value === undefined) continue;
    const priorValue = priorRecord[key];
    const clears =
      value === null ||
      value === false ||
      (Array.isArray(value) && value.length === 0);
    const hadValue =
      priorValue !== null &&
      priorValue !== false &&
      !(Array.isArray(priorValue) && priorValue.length === 0);
    if (clears && hadValue) continue; // never let a vague turn silently drop prior constraints
    patch[key] = value;
  }
  return patch as Partial<AiConstraints>;
}

function parseExtractionOutput(
  raw: unknown,
  prior: AiConstraints
): { ok: true; value: ExtractionValue } | { ok: false; issues: string[] } {
  const obj = asRecord(raw);
  if (!obj) return { ok: false, issues: ["schema:not_object"] };
  const rawConstraints = asRecord(obj.constraints);
  if (!rawConstraints) return { ok: false, issues: ["schema:missing_constraints"] };
  const issues: string[] = [];

  let constraints: AiConstraints;
  try {
    constraints = mergeAiConstraints(prior, buildProtectivePatch(prior, rawConstraints));
  } catch {
    return { ok: false, issues: ["schema:invalid_constraints"] };
  }
  if (
    (obj.needs_clarification !== undefined &&
      typeof obj.needs_clarification !== "boolean") ||
    (obj.out_of_scope !== undefined && typeof obj.out_of_scope !== "boolean")
  ) {
    issues.push("schema:invalid_flags");
  }
  let clarifyingQuestion: string | null = null;
  if (typeof obj.clarifying_question === "string" && obj.clarifying_question.trim()) {
    clarifyingQuestion = obj.clarifying_question.trim().slice(0, 240);
  }
  const assumptions = Array.isArray(obj.assumptions)
    ? (obj.assumptions as unknown[])
        .filter((entry): entry is string => typeof entry === "string")
        .map((entry) => entry.trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 5)
    : [];
  if (issues.length > 0) return { ok: false, issues };

  return {
    ok: true,
    value: {
      constraints,
      needsClarification: obj.needs_clarification === true,
      clarifyingQuestion,
      outOfScope: obj.out_of_scope === true,
      assumptions,
    },
  };
}

/**
 * Payload sent to the ranking model. Kept intentionally compact: Groq's free
 * tier has a small tokens-per-minute budget, and every value the model needs
 * for grounded copy is here while card values always come from the database
 * rows we join back after validation. Raw paise values, internal scores/ranks
 * and long search summaries are omitted — the prompt works from formatted
 * price labels and the model copies prices verbatim.
 */
function compactCandidate(candidate: AiCandidate): Record<string, unknown> {
  const specs: Record<string, unknown> = {
    cpu: candidate.specs.cpu,
    ram_gb: candidate.specs.ram_gb,
    storage_gb: candidate.specs.storage_gb,
    gpu: candidate.specs.gpu,
    screen_in: candidate.specs.screen_in,
    weight_kg: candidate.specs.weight_kg,
  };
  if (candidate.specs.gpu_type) specs.gpu_type = candidate.specs.gpu_type;
  if (candidate.specs.os) specs.os = candidate.specs.os;
  return {
    product_id: candidate.product_id,
    variant_id: candidate.variant_id,
    title: candidate.title,
    brand: candidate.brand,
    price_label: formatInr(candidate.price_paise),
    ...(candidate.mrp_paise && candidate.mrp_paise > candidate.price_paise
      ? { mrp_label: formatInr(candidate.mrp_paise) }
      : {}),
    grade: candidate.grade,
    battery_health_pct: candidate.battery_health_pct,
    warranty_months: candidate.warranty_months,
    specs,
    use_case_tags: candidate.use_case_tags,
  };
}

function compactRecentMessages(
  messages: Array<{ role: string; content: string }>,
  count = 3
): Array<{ role: string; content: string }> {
  return messages.slice(-count).map((message) => ({
    role: message.role,
    content: String(message.content ?? "").slice(0, 240),
  }));
}

function compactDiscoveryForPrompt(discovery: AiDiscoveryState): Record<string, unknown> {
  return {
    clarification_count: discovery.clarification_count,
    last_question_id: discovery.last_question_id,
    skipped: discovery.skipped,
    not_sure_use_case: discovery.not_sure_use_case ?? false,
    desk_only: discovery.desk_only ?? false,
    travel_daily: discovery.travel_daily ?? false,
    travel_not_sure: discovery.travel_not_sure ?? false,
    battery_full_day: discovery.battery_full_day ?? false,
    battery_not_sure: discovery.battery_not_sure ?? false,
    performance_priority: discovery.performance_priority ?? false,
    last_top: discovery.last_top ?? null,
  };
}

/**
 * Turns that are wholly determined by the deterministic rule parser (scripted
 * discovery chips, refinement chips, skip/closest-match actions) do not need
 * the extraction LLM call. This keeps latency and token use low and avoids
 * burning the shared TPM budget on inputs whose meaning is already exact.
 */
function shouldUseRulesOnlyExtraction(intent: ReturnType<typeof parseRuleIntent>): boolean {
  // Any explicitly parseable constraint (budget, use case, spec, brand, weight,
  // battery, grade, warranty, screen, OS) already captures what this turn
  // states; scripted discovery/refinement answers are deterministic too. In
  // both cases skip the extraction LLM call to save latency and the shared
  // Groq free-tier token budget. Vague or purely conversational turns (no
  // parsed constraint) still go through LLM extraction.
  return Boolean(
    Object.keys(intent.patch).length > 0 ||
      intent.matchedChip ||
      intent.refinement ||
      intent.skip ||
      intent.closestMatches ||
      intent.notSureUseCase ||
      intent.notSureTravel ||
      intent.notSureBattery ||
      intent.deskOnly ||
      intent.travelDaily ||
      intent.batteryFullDay ||
      intent.performancePriority
  );
}

interface RankingValue {
  output: AiRankingOutput;
  selections: RankedCandidateSelection[];
}

function coerceRankingProse(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((entry) => entry !== null && entry !== undefined)
      .map((entry) => String(entry).trim())
      .filter(Boolean)
      .join(" ");
  }
  if (typeof value === "number") return String(value);
  return value;
}

/**
 * Fills harmless omissions (for example a null `trade_offs`) with an honest,
 * grounded line before strict validation. Essential fields like `why_it_fits`
 * are left empty so the normal corrective retry can ask the model again.
 */
function normalizeRankingRaw(raw: unknown): unknown {
  const obj = asRecord(raw);
  if (!obj) return raw;
  const next: Record<string, unknown> = { ...obj };
  next.message = coerceRankingProse(obj.message);
  if (obj.why_not_others !== undefined && obj.why_not_others !== null) {
    const whyNot = coerceRankingProse(obj.why_not_others);
    if (typeof whyNot === "string" && whyNot.trim()) {
      next.why_not_others = whyNot.trim();
    } else {
      delete next.why_not_others;
    }
  }
  if (Array.isArray(obj.recommendations)) {
    next.recommendations = obj.recommendations.map((entry) => {
      const rec = asRecord(entry);
      if (!rec) return entry;
      const trade = coerceRankingProse(rec.trade_offs);
      const hasTrade = typeof trade === "string" && trade.trim().length > 0;
      const variantId =
        typeof rec.variant_id === "string" && rec.variant_id.trim()
          ? rec.variant_id.trim()
          : undefined;
      return {
        ...rec,
        ...(variantId ? { variant_id: variantId } : { variant_id: undefined }),
        why_it_fits: coerceRankingProse(rec.why_it_fits),
        trade_offs: hasTrade
          ? trade
          : "It is a refurbished unit, so check the grade and cosmetic notes on the product page before buying.",
      };
    });
  }
  const cleanStringList = (value: unknown): string[] | undefined => {
    if (Array.isArray(value)) {
      return value
        .map((entry) => (entry === null || entry === undefined ? "" : String(entry).trim()))
        .filter(Boolean);
    }
    if (typeof value === "string") {
      return value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);
    }
    return undefined;
  };
  if (obj.follow_up_chips !== undefined && obj.follow_up_chips !== null) {
    const chips = cleanStringList(obj.follow_up_chips);
    if (chips) next.follow_up_chips = chips;
  }
  if (obj.assumptions !== undefined && obj.assumptions !== null) {
    const assumptions = cleanStringList(obj.assumptions);
    if (assumptions) next.assumptions = assumptions;
  }
  return next;
}

function parseRankingOutput(
  raw: unknown,
  candidates: AiCandidate[],
  constraints: AiConstraints,
  topN: number
): { ok: true; value: RankingValue } | { ok: false; issues: string[] } {
  const parsed = aiRankingOutputSchema.safeParse(normalizeRankingRaw(raw));
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues
        .slice(0, 6)
        .map((issue) => `schema:${issue.path.join(".") || "output"}:${issue.code}`),
    };
  }
  const validation = validateRankingOutput({
    output: parsed.data,
    candidates,
    constraints,
    topN,
  });
  if (!validation.ok) return { ok: false, issues: validation.issues.slice(0, 8) };
  return {
    ok: true,
    value: {
      output: parsed.data,
      selections: validation.selections,
    },
  };
}

// ---------------------------------------------------------------------------
// Assumptions helper
// ---------------------------------------------------------------------------

function buildAssumptions(input: {
  llmAssumptions: string[];
  constraints: AiConstraints;
  discovery: AiDiscoveryState;
  userText: string;
  skippedNow: boolean;
}): string[] {
  const { constraints, discovery, userText } = input;
  const result: string[] = [];
  const push = (text: string) => {
    const clean = text.trim().slice(0, 140);
    if (!clean) return;
    if (result.some((entry) => entry.toLowerCase() === clean.toLowerCase())) return;
    if (result.length < 5) result.push(clean);
  };
  for (const assumption of input.llmAssumptions) push(assumption);
  const alreadyCovers = (pattern: RegExp) =>
    result.some((entry) => pattern.test(entry));

  if (
    constraints.use_cases.length === 0 &&
    (discovery.skipped || discovery.not_sure_use_case || input.skippedNow)
  ) {
    if (!alreadyCovers(/use case|mix|not sure/i)) {
      const budget =
        constraints.budget_max_paise !== null
          ? ` up to ${formatInr(constraints.budget_max_paise)}`
          : "";
      push(`No specific use case chosen — showing a mix of in-stock laptops${budget}.`);
    }
  }
  if (
    input.skippedNow &&
    constraints.budget_max_paise !== null &&
    !alreadyCovers(/budget|₹/)
  ) {
    push(`Assuming a budget up to ${formatInr(constraints.budget_max_paise)} and no brand preference.`);
  }
  if (
    discovery.travel_daily &&
    constraints.weight_max_kg !== null &&
    constraints.weight_max_kg <= 1.6 &&
    !/\bkg\b|\bkilo/i.test(userText) &&
    !alreadyCovers(/light|weight|kg|travel|portable/i)
  ) {
    push(`Treating daily travel as preferring a light laptop (${constraints.weight_max_kg} kg or less).`);
  }
  if (
    discovery.battery_full_day &&
    constraints.battery_min_pct !== null &&
    !/battery[^%]{0,16}\d{2,3}\s*%/i.test(userText) &&
    !alreadyCovers(/batter/i)
  ) {
    push(`Treating full-day battery as battery health of ${constraints.battery_min_pct}% or more.`);
  }
  return result.slice(0, 5);
}

function questionRequestChips(): string[] {
  return [...AI_EXAMPLE_PROMPTS];
}

// ---------------------------------------------------------------------------
// Main orchestrator
// ---------------------------------------------------------------------------

export async function createAiChatStream(input: {
  body: AiChatRequest;
  requestId: string;
}): Promise<Response> {
  const { body } = input;
  const startedAt = performance.now();

  const apiKey = process.env.GROQ_API_KEY?.trim() ?? "";
  const day = istDayString();

  // --- Pre-stream: config, usage caps, session ---
  let config: AiConfig;
  try {
    config = await fetchAiConfig();
  } catch (error) {
    console.error("[ai] config load failed", error);
    throw new AiChatError(503, "SERVICE_UNAVAILABLE", "AI recommendations are temporarily unavailable. Please try again.");
  }

  let sessionId = body.session_id?.trim() || null;
  let context: AiSessionContext | null = null;
  try {
    if (sessionId) {
      context = await fetchAiSessionContext(sessionId);
      if (!context) sessionId = null;
    }
    if (!sessionId) {
      const created = await createAiSessionRemote({
        anon_user_id: body.anon_user_id,
        entry_point: body.entry_point,
        prompt_version: config.prompt_version,
        primary_model: config.primary_model,
      });
      sessionId = created.session_id;
      context = null;
    }
  } catch (error) {
    console.error("[ai] session setup failed", error);
    throw new AiChatError(503, "SERVICE_UNAVAILABLE", "AI recommendations are temporarily unavailable. Please try again.");
  }

  if (context && context.turn_count >= 20) {
    throw new AiChatError(
      429,
      "AI_RATE_LIMITED",
      "This chat has reached its 20-message limit. Please start a new chat to continue.",
      { details: { reason: "session_turn_cap", limit: 20 } }
    );
  }

  const [backendUsage, redisUsage] = apiKey
    ? await Promise.all([fetchAiUsageToday(), readAiUsageCounters(day)])
    : [null, { tokens: 0, costMicros: 0 }];
  const usedTokens = Math.max(Number(backendUsage?.tokens ?? 0), redisUsage.tokens);
  const usedCost = Math.max(
    Number(backendUsage?.estimated_cost_usd_micros ?? 0),
    redisUsage.costMicros
  );
  const capReached =
    (config.daily_token_cap > 0 && usedTokens >= config.daily_token_cap) ||
    (config.daily_cost_cap_usd_micros > 0 && usedCost >= config.daily_cost_cap_usd_micros);

  let disabledReason: DeterministicReason | null = null;
  let configErrorCode: string | null = null;
  if (config.kill_switch) {
    disabledReason = "kill_switch";
  } else if (!apiKey) {
    disabledReason = "fallback";
    configErrorCode = "missing_groq_key";
  } else if (capReached) {
    disabledReason = "fallback";
    configErrorCode = "daily_cap_reached";
  }

  const prompt: AiPromptPayload | null =
    disabledReason === null ? await fetchAiPrompt(config.prompt_version) : null;

  const params = prompt?.config.parameters ?? {};
  const temperatureExtraction = params.temperature_extraction ?? 0.1;
  const temperatureRanking = params.temperature_ranking ?? 0.2;
  const maxTokensExtraction = params.max_tokens_extraction ?? 700;
  const maxTokensRanking = params.max_tokens_ranking ?? 900;
  const timeoutPrimary = params.timeout_ms_primary ?? 8000;
  const timeoutSecondary = params.timeout_ms_secondary ?? 8000;
  const totalBudget = params.timeout_ms_total ?? 20000;
  const deadline = startedAt + totalBudget;

  const turnId = shortId("ait");
  const encoder = new TextEncoder();
  const finalSessionId = sessionId;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let firstTokenMs: number | null = null;
      const send = (event: AiStreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const sendText = async (message: string) => {
        for (const chunk of chunkMessage(message)) {
          if (firstTokenMs === null) {
            firstTokenMs = Math.round(performance.now() - startedAt);
          }
          send({ type: "text", delta: chunk });
          await sleep(8);
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      };

      const cost = emptyRunCost();
      cost.errorCode = configErrorCode;
      const recentMessages = context?.recent_messages ?? [];
      const priorConstraints = normalizeConstraints(
        context?.constraints ?? EMPTY_AI_CONSTRAINTS
      );
      const lastTurn =
        context && context.turns.length > 0
          ? context.turns[context.turns.length - 1]
          : null;
      const priorDiscovery: AiDiscoveryState = lastTurn
        ? readAiDiscoveryState(lastTurn.extracted_constraints)
        : defaultAiDiscoveryState();

      try {
        send({ type: "session", session_id: finalSessionId, turn_id: turnId });

        const rawMessage = body.message.trim();
        const redaction = redactPii(rawMessage);
        const userText = redaction.text || rawMessage;
        const injectionAttempt =
          detectInjectionAttempt(rawMessage) || detectInjectionAttempt(userText);

        const baseLevel = disabledReason ? 2 : 0;
        const noticeForDisabled = (level: number, reason: DeterministicReason | null) => {
          if (reason === "kill_switch") {
            send({ type: "notice", kind: "kill_switch", message: AI_KILL_SWITCH_NOTICE });
          } else if (level >= 2) {
            send({ type: "notice", kind: "fallback", message: AI_FALLBACK_NOTICE });
          }
        };

        const flags: string[] = [];
        if (redaction.hadPii) flags.push("pii_redacted");
        for (const flag of flags) addFlag(cost, flag);

        // --- Prompt injection: refuse deterministically, never call the LLM ---
        if (injectionAttempt) {
          addFlag(cost, "injection_attempt");
          const message = AI_INJECTION_REFUSAL_MESSAGE;
          await sendText(message);
          if (redaction.hadPii) {
            send({ type: "notice", kind: "pii", message: AI_PII_NOTE });
          }
          noticeForDisabled(baseLevel, disabledReason);
          const discovery: AiDiscoveryState = {
            ...priorDiscovery,
            last_question_id: null,
            assumptions: [],
          };
          send({
            type: "done",
            turn_id: turnId,
            chips: questionRequestChips(),
            follow_up_chips: [],
            requirements: [],
            assumptions: [],
            clarification_count: discovery.clarification_count,
            question_id: null,
            no_match: null,
            fallback_level: baseLevel,
          });
          await Promise.all([
            logAiTurnRemote(finalSessionId, {
              turn_id: turnId,
              user_message_redacted: userText,
              assistant_message_redacted: message,
              extracted_constraints: {
                ...priorConstraints,
                _assumptions: [],
                _discovery: discovery,
              } as unknown as Record<string, unknown>,
              filters_applied: {},
              candidate_count: 0,
              candidates: [],
              top_product_ids: [],
              prompt_version: prompt?.version ?? config.prompt_version,
              model_id: "deterministic",
              fallback_level: baseLevel,
              latency_ms: Math.round(performance.now() - startedAt),
              first_token_ms: firstTokenMs,
              tokens_in: cost.tokensIn,
              tokens_out: cost.tokensOut,
              estimated_cost_usd_micros: cost.costMicros,
              error_code: disabledReason ? configErrorCode : null,
              guardrail_flags: cost.guardrailFlags,
            }),
            bumpAiUsageCounters(
              day,
              cost.tokensIn + cost.tokensOut,
              cost.costMicros
            ),
          ]);
          close();
          return;
        }

        const ruleIntent = parseRuleIntent(userText, {
          lastQuestionId: priorDiscovery.last_question_id,
        });

        // --- Obvious out-of-scope request (rule-detected, no LLM call) ---
        if (ruleIntent.obviousOutOfScope) {
          addFlag(cost, "out_of_scope");
          const message = AI_OUT_OF_SCOPE_MESSAGE;
          const discovery: AiDiscoveryState = {
            ...priorDiscovery,
            last_question_id: null,
            assumptions: [],
          };
          await sendText(message);
          send({ type: "notice", kind: "out_of_scope", message });
          if (redaction.hadPii) {
            send({ type: "notice", kind: "pii", message: AI_PII_NOTE });
          }
          noticeForDisabled(baseLevel, disabledReason);
          send({
            type: "done",
            turn_id: turnId,
            chips: questionRequestChips(),
            follow_up_chips: [],
            requirements: [],
            assumptions: [],
            clarification_count: discovery.clarification_count,
            question_id: null,
            no_match: null,
            fallback_level: baseLevel,
          });
          await Promise.all([
            logAiTurnRemote(finalSessionId, {
              turn_id: turnId,
              user_message_redacted: userText,
              assistant_message_redacted: message,
              extracted_constraints: {
                ...priorConstraints,
                _assumptions: [],
                _discovery: discovery,
              } as unknown as Record<string, unknown>,
              filters_applied: {},
              candidate_count: 0,
              candidates: [],
              top_product_ids: [],
              prompt_version: prompt?.version ?? config.prompt_version,
              model_id: "deterministic",
              fallback_level: baseLevel,
              latency_ms: Math.round(performance.now() - startedAt),
              first_token_ms: firstTokenMs,
              tokens_in: cost.tokensIn,
              tokens_out: cost.tokensOut,
              estimated_cost_usd_micros: cost.costMicros,
              error_code: disabledReason ? configErrorCode : null,
              guardrail_flags: cost.guardrailFlags,
            }),
            bumpAiUsageCounters(
              day,
              cost.tokensIn + cost.tokensOut,
              cost.costMicros
            ),
          ]);
          close();
          return;
        }

        // --- Requirement extraction: LLM call 1 or deterministic rules ---
        let effectiveDisabled: DeterministicReason | null = disabledReason;
        let fallbackLevel = baseLevel;
        let finalConstraints: AiConstraints = applyRuleIntent(
          priorConstraints,
          ruleIntent,
          priorDiscovery.last_top
        );
        let llmAssumptions: string[] = [];
        let llmOutOfScope = false;

        if (
          disabledReason === null &&
          prompt &&
          !shouldUseRulesOnlyExtraction(ruleIntent)
        ) {
          const extractionPrompt = prompt.config.extraction_prompt ?? "";
          const systemPrompt = [prompt.system_prompt, extractionPrompt]
            .filter(Boolean)
            .join("\n\n");
          const extractionInput = {
            message: userText,
            prior_constraints: priorConstraints,
            prior_discovery: compactDiscoveryForPrompt(priorDiscovery),
            recent_messages: compactRecentMessages(recentMessages, 3),
          };
          const extractionCost = emptyRunCost();
          const result = await callWithModelChain<ExtractionValue>(
            {
              apiKey,
              primary: config.primary_model,
              secondary: config.fallback_model,
              systemPrompt,
              userPayload: JSON.stringify(extractionInput),
              temperature: temperatureExtraction,
              maxTokens: maxTokensExtraction,
              timeoutPrimary,
              timeoutSecondary,
              deadline,
              parse: (raw) => parseExtractionOutput(raw, priorConstraints),
              correctivePrompt: (issues) =>
                `Your previous reply could not be used (${issues.join("; ")}). Return ONLY a valid JSON object with the exact requested schema: constraints (all fields), needs_clarification, clarifying_question, out_of_scope, assumptions. Start from prior_constraints and change only what the latest message states or clearly implies.`,
              flagPrefix: "extraction",
            },
            extractionCost
          );
          cost.tokensIn += extractionCost.tokensIn;
          cost.tokensOut += extractionCost.tokensOut;
          cost.costMicros += extractionCost.costMicros;
          cost.modelRef = extractionCost.modelRef || cost.modelRef;
          for (const flag of extractionCost.guardrailFlags) addFlag(cost, flag);
          if (!result.ok) {
            effectiveDisabled = "fallback";
            fallbackLevel = 2;
            cost.errorCode = extractionCost.errorCode ?? "llm_failed";
            // Deterministic constraints were already computed above.
          } else {
            fallbackLevel = result.fallbackLevel;
            cost.errorCode = null;
            const extracted = result.value;
            llmOutOfScope = extracted.outOfScope;
            llmAssumptions = extracted.assumptions;
            finalConstraints = applyRuleIntent(
              extracted.constraints,
              ruleIntent,
              priorDiscovery.last_top
            );
          }
        }

        // --- LLM-detected out-of-scope ---
        if (llmOutOfScope) {
          addFlag(cost, "out_of_scope");
          const discovery: AiDiscoveryState = {
            ...priorDiscovery,
            last_question_id: null,
            assumptions: [],
          };
          const message = AI_OUT_OF_SCOPE_MESSAGE;
          await sendText(message);
          send({ type: "notice", kind: "out_of_scope", message });
          if (redaction.hadPii) {
            send({ type: "notice", kind: "pii", message: AI_PII_NOTE });
          }
          send({
            type: "done",
            turn_id: turnId,
            chips: questionRequestChips(),
            follow_up_chips: [],
            requirements: describeRequirementChips(finalConstraints, discovery),
            assumptions: [],
            clarification_count: discovery.clarification_count,
            question_id: null,
            no_match: null,
            fallback_level: fallbackLevel,
          });
          await Promise.all([
            logAiTurnRemote(finalSessionId, {
              turn_id: turnId,
              user_message_redacted: userText,
              assistant_message_redacted: message,
              extracted_constraints: {
                ...finalConstraints,
                _assumptions: [],
                _discovery: discovery,
              } as unknown as Record<string, unknown>,
              filters_applied: {},
              candidate_count: 0,
              candidates: [],
              top_product_ids: [],
              prompt_version: prompt?.version ?? config.prompt_version,
              model_id: cost.modelRef || "deterministic",
              fallback_level: fallbackLevel,
              latency_ms: Math.round(performance.now() - startedAt),
              first_token_ms: firstTokenMs,
              tokens_in: cost.tokensIn,
              tokens_out: cost.tokensOut,
              estimated_cost_usd_micros: cost.costMicros,
              error_code: cost.errorCode,
              guardrail_flags: cost.guardrailFlags,
            }),
            bumpAiUsageCounters(
              day,
              cost.tokensIn + cost.tokensOut,
              cost.costMicros
            ),
          ]);
          close();
          return;
        }

        // --- Merge discovery state from rule intent ---
        const discovery: AiDiscoveryState = {
          ...priorDiscovery,
          last_question_id: null,
          assumptions: [],
        };
        if (ruleIntent.travelDaily) {
          discovery.travel_daily = true;
          discovery.desk_only = false;
          discovery.travel_not_sure = false;
        }
        if (ruleIntent.deskOnly) {
          discovery.desk_only = true;
          discovery.travel_daily = false;
          discovery.travel_not_sure = false;
        }
        if (ruleIntent.notSureTravel) discovery.travel_not_sure = true;
        if (ruleIntent.batteryFullDay) {
          discovery.battery_full_day = true;
          discovery.battery_not_sure = false;
        }
        if (ruleIntent.notSureBattery) discovery.battery_not_sure = true;
        if (ruleIntent.performancePriority) discovery.performance_priority = true;
        if (ruleIntent.notSureUseCase) discovery.not_sure_use_case = true;
        if (ruleIntent.skip) discovery.skipped = true;

        const assumptions = buildAssumptions({
          llmAssumptions,
          constraints: finalConstraints,
          discovery,
          userText,
          skippedNow: ruleIntent.skip,
        });

        // --- Discovery question (scripted, plain language, max 3/session) ---
        const question = nextDiscoveryQuestion({
          constraints: finalConstraints,
          discovery,
          justSkipped: ruleIntent.skip,
          justNotSureUseCase: ruleIntent.notSureUseCase,
        });

        if (
          !question.proceed &&
          question.question_id &&
          !questionUsesJargon(question.text, ruleIntent.mentionTerms)
        ) {
          discovery.clarification_count = Math.min(
            3,
            priorDiscovery.clarification_count + 1
          );
          discovery.last_question_id = question.question_id;
          const message = question.text;
          await sendText(message);
          if (redaction.hadPii) {
            send({ type: "notice", kind: "pii", message: AI_PII_NOTE });
          }
          noticeForDisabled(fallbackLevel, effectiveDisabled);
          send({
            type: "done",
            turn_id: turnId,
            chips: question.chips,
            follow_up_chips: [],
            requirements: describeRequirementChips(finalConstraints, discovery),
            assumptions,
            clarification_count: discovery.clarification_count,
            question_id: question.question_id,
            no_match: null,
            fallback_level: fallbackLevel,
          });
          await Promise.all([
            logAiTurnRemote(finalSessionId, {
              turn_id: turnId,
              user_message_redacted: userText,
              assistant_message_redacted: message,
              extracted_constraints: {
                ...finalConstraints,
                _assumptions: assumptions,
                _discovery: discovery,
              } as unknown as Record<string, unknown>,
              filters_applied: {},
              candidate_count: 0,
              candidates: [],
              top_product_ids: [],
              prompt_version: prompt?.version ?? config.prompt_version,
              model_id:
                cost.modelRef || (fallbackLevel >= 2 ? "deterministic" : ""),
              fallback_level: fallbackLevel,
              latency_ms: Math.round(performance.now() - startedAt),
              first_token_ms: firstTokenMs,
              tokens_in: cost.tokensIn,
              tokens_out: cost.tokensOut,
              estimated_cost_usd_micros: cost.costMicros,
              error_code: cost.errorCode,
              guardrail_flags: cost.guardrailFlags,
            }),
            bumpAiUsageCounters(
              day,
              cost.tokensIn + cost.tokensOut,
              cost.costMicros
            ),
          ]);
          close();
          return;
        }
        discovery.last_question_id = null;
        discovery.assumptions = assumptions;

        // --- Deterministic candidate retrieval (pool ≤ 20) ---
        const poolLimit = Math.max(1, Math.min(20, config.candidate_pool_limit));
        let candidatesResponse = await fetchAiCandidates({
          session_id: finalSessionId,
          query_text: userText,
          constraints: finalConstraints,
          limit: poolLimit,
        });

        // "More battery" raises the battery floor relative to the previous top
        // pick. If that exact step leaves nothing in stock, settle on the best
        // battery health actually available under the shopper's other filters
        // instead of dead-ending on a refinement chip.
        if (
          ruleIntent.refinement === "more_battery" &&
          candidatesResponse.count === 0 &&
          finalConstraints.battery_min_pct !== null
        ) {
          const withoutBatteryFloor = { ...finalConstraints, battery_min_pct: null };
          const wider = await fetchAiCandidates({
            session_id: finalSessionId,
            query_text: userText,
            constraints: withoutBatteryFloor,
            limit: poolLimit,
          });
          const bestBattery = wider.candidates.reduce(
            (best, candidate) => Math.max(best, candidate.battery_health_pct),
            0
          );
          if (wider.count > 0 && bestBattery > 0) {
            finalConstraints = { ...finalConstraints, battery_min_pct: bestBattery };
            const tightened = await fetchAiCandidates({
              session_id: finalSessionId,
              query_text: userText,
              constraints: finalConstraints,
              limit: poolLimit,
            });
            if (tightened.count > 0) candidatesResponse = tightened;
          }
        }

        // "Show more" pages through the remaining pool without changing constraints.
        const shownBefore =
          ruleIntent.refinement === "show_more" ? priorDiscovery.shown_product_ids ?? [] : [];
        let pagedShowMore = false;
        if (ruleIntent.refinement === "show_more" && shownBefore.length > 0) {
          const shownSet = new Set(shownBefore);
          const remaining = candidatesResponse.candidates.filter(
            (candidate) => !shownSet.has(candidate.product_id)
          );
          if (remaining.length > 0) {
            candidatesResponse = {
              ...candidatesResponse,
              candidates: remaining,
              count: remaining.length,
            };
            pagedShowMore = true;
          }
        }

        // Explicit "Show closest matches" relaxation only (never silent).
        let closestMatches = false;
        let relaxedWorking: AiConstraints | null = null;
        if (ruleIntent.closestMatches && candidatesResponse.count === 0) {
          const failedKeys = priorDiscovery.last_failed_constraints ?? [];
          const stages: string[][] = [
            failedKeys,
            [
              "battery_min_pct",
              "grades",
              "weight_max_kg",
              "warranty_min_months",
              "screen_min_in",
              "screen_max_in",
              "os",
            ],
            ["ram_min_gb", "storage_min_gb", "gpu_required", "gpu_type"],
            ["brands", "preferred_brands"],
            ["use_cases", "budget_min_paise", "budget_max_paise"],
          ];
          let working = finalConstraints;
          for (const stage of stages) {
            if (stage.length === 0) continue;
            working = removeAiConstraintKeys(working, stage);
            const attempt = await fetchAiCandidates({
              session_id: finalSessionId,
              query_text: userText,
              constraints: working,
              limit: poolLimit,
            });
            if (attempt.count > 0) {
              candidatesResponse = attempt;
              relaxedWorking = working;
              closestMatches = true;
              break;
            }
          }
          if (candidatesResponse.count === 0) {
            working = removeAiConstraintKeys(working, [
              "use_cases",
              "budget_min_paise",
              "budget_max_paise",
              "preferred_brands",
              "brands",
            ]);
            const attempt = await fetchAiCandidates({
              session_id: finalSessionId,
              query_text: userText,
              constraints: working,
              limit: poolLimit,
            });
            if (attempt.count > 0) {
              candidatesResponse = attempt;
              relaxedWorking = working;
              closestMatches = true;
            }
          }
        }

        // --- No-match path (never padded, never a silent relaxation) ---
        if (candidatesResponse.count === 0) {
          const noMatch = candidatesResponse.no_match_reason ?? {
            failed_constraints: [],
            relaxation_options: [] as AiRelaxationOption[],
          };
          discovery.last_failed_constraints = noMatch.failed_constraints;
          discovery.last_relaxations = noMatch.relaxation_options;
          const message = buildDeterministicNoMatchMessage(noMatch, finalConstraints);
          const chipLabels = noMatch.relaxation_options.map((option) => option.label);
          await sendText(message);
          send({
            type: "notice",
            kind: "no_match",
            message:
              "No exact matches — pick an option below if you would like to adjust your requirements.",
          });
          if (redaction.hadPii) {
            send({ type: "notice", kind: "pii", message: AI_PII_NOTE });
          }
          noticeForDisabled(fallbackLevel, effectiveDisabled);
          send({
            type: "done",
            turn_id: turnId,
            chips: chipLabels,
            follow_up_chips: [],
            requirements: describeRequirementChips(finalConstraints, discovery),
            assumptions,
            clarification_count: discovery.clarification_count,
            question_id: null,
            no_match: noMatch,
            fallback_level: fallbackLevel,
          });
          await Promise.all([
            logAiTurnRemote(finalSessionId, {
              turn_id: turnId,
              user_message_redacted: userText,
              assistant_message_redacted: message,
              extracted_constraints: {
                ...finalConstraints,
                _assumptions: assumptions,
                _discovery: discovery,
              } as unknown as Record<string, unknown>,
              filters_applied: candidatesResponse.filters_applied as unknown as Record<
                string,
                unknown
              >,
              candidate_count: 0,
              candidates: [],
              top_product_ids: [],
              prompt_version: prompt?.version ?? config.prompt_version,
              model_id:
                cost.modelRef || (fallbackLevel >= 2 ? "deterministic" : ""),
              fallback_level: fallbackLevel,
              latency_ms: Math.round(performance.now() - startedAt),
              first_token_ms: firstTokenMs,
              tokens_in: cost.tokensIn,
              tokens_out: cost.tokensOut,
              estimated_cost_usd_micros: cost.costMicros,
              error_code: cost.errorCode,
              guardrail_flags: cost.guardrailFlags,
            }),
            bumpAiUsageCounters(
              day,
              cost.tokensIn + cost.tokensOut,
              cost.costMicros
            ),
          ]);
          close();
          return;
        }

        // --- Ranking: LLM call 2 or deterministic fallback ---
        const candidates = candidatesResponse.candidates;
        const topN = Math.max(1, Math.min(3, config.top_n));
        const candidateById = new Map(
          candidates.map((candidate) => [candidate.product_id, candidate])
        );
        let message: string;
        let selections: RankedCandidateSelection[];
        let followUpChips: string[];

        if (closestMatches) {
          // User explicitly asked for closest matches: deterministic, labelled.
          const workingConstraints = relaxedWorking ?? finalConstraints;
          const ranked = buildDeterministicRanking({
            candidates,
            constraints: workingConstraints,
            topN,
            discovery,
          });
          selections = ranked.selections;
          const missing = (priorDiscovery.last_failed_constraints ?? [])
            .map((key) => constraintLabelForFailure(key, finalConstraints))
            .filter(Boolean);
          message =
            missing.length > 0
              ? `These are the closest in-stock matches, but they do not meet every requirement you stated (${missing.join(", ")}). Choose one of the options below or adjust your requirements.`
              : "These are the closest in-stock matches available right now — they may not meet every requirement you stated. You can adjust your requirements or compare them below.";
          followUpChips = normalizeFollowUpChips(undefined);
          fallbackLevel = Math.max(fallbackLevel, 2);
          discovery.last_relaxations = [];
          discovery.last_failed_constraints = [];
        } else if (effectiveDisabled === null && prompt) {
          const rankingPrompt = prompt.config.ranking_prompt ?? "";
          const systemPrompt = [prompt.system_prompt, rankingPrompt]
            .filter(Boolean)
            .join("\n\n");
          const rankingConstraints = {
            ...finalConstraints,
            budget_max_label:
              finalConstraints.budget_max_paise !== null
                ? formatInr(finalConstraints.budget_max_paise)
                : null,
            budget_min_label:
              finalConstraints.budget_min_paise !== null
                ? formatInr(finalConstraints.budget_min_paise)
                : null,
          };
          const rankingPool = candidates.slice(0, poolLimit);
          const rankingInput = {
            constraints: rankingConstraints,
            assumptions,
            candidates: rankingPool.map(compactCandidate),
            recent_messages: compactRecentMessages(recentMessages, 3),
          };
          const rankingCost = emptyRunCost();
          const result = await callWithModelChain<RankingValue>(
            {
              apiKey,
              primary: config.primary_model,
              secondary: config.fallback_model,
              systemPrompt,
              userPayload: JSON.stringify(rankingInput),
              temperature: temperatureRanking,
              maxTokens: maxTokensRanking,
              reasoningEffort: "low",
              timeoutPrimary,
              timeoutSecondary,
              deadline,
              parse: (raw) =>
                parseRankingOutput(raw, rankingPool, finalConstraints, topN),
              correctivePrompt: (issues) =>
                `Your previous reply failed validation (${issues.join("; ")}). Fix every issue and return ONLY the corrected JSON object: message (max 3 sentences), recommendations (exactly ${Math.min(topN, rankingPool.length)} unique candidates from the list, ranks 1..${Math.min(topN, rankingPool.length)}, product_id, variant_id, why_it_fits, trade_offs), follow_up_chips, assumptions. Every number in why_it_fits/trade_offs must appear in THAT SAME candidate entry; do not borrow facts from other candidates. Prices must match that candidate's price_label exactly, never a paise value.`,
              flagPrefix: "guardrail",
            },
            rankingCost
          );
          cost.tokensIn += rankingCost.tokensIn;
          cost.tokensOut += rankingCost.tokensOut;
          cost.costMicros += rankingCost.costMicros;
          cost.modelRef = rankingCost.modelRef || cost.modelRef;
          for (const flag of rankingCost.guardrailFlags) addFlag(cost, flag);
          if (result.ok) {
            fallbackLevel = result.fallbackLevel;
            cost.errorCode = null;
            message = result.value.output.message.trim();
            selections = result.value.selections;
            followUpChips = normalizeFollowUpChips(result.value.output.follow_up_chips);
          } else {
            effectiveDisabled = "fallback";
            fallbackLevel = 2;
            cost.errorCode = rankingCost.errorCode ?? "llm_failed";
            const ranked = buildDeterministicRanking({
              candidates,
              constraints: finalConstraints,
              topN,
              discovery,
            });
            message = ranked.output.message;
            selections = ranked.selections;
            followUpChips = normalizeFollowUpChips(undefined);
          }
        } else {
          const ranked = buildDeterministicRanking({
            candidates,
            constraints: finalConstraints,
            topN,
            discovery,
          });
          message = ranked.output.message;
          selections = ranked.selections;
          followUpChips = normalizeFollowUpChips(undefined);
          fallbackLevel = 2;
        }

        // Update discovery last_top from rank-1 candidate.
        const topSelection = selections[0];
        if (topSelection) {
          const topCandidate =
            candidateById.get(topSelection.candidate.product_id) ?? topSelection.candidate;
          discovery.last_top = {
            product_id: topCandidate.product_id,
            variant_id: topCandidate.variant_id,
            price_paise: topCandidate.price_paise,
            weight_kg: topCandidate.specs.weight_kg,
            battery_health_pct: topCandidate.battery_health_pct,
          };
        }
        discovery.last_relaxations = [];
        discovery.last_failed_constraints = [];

        const cards: AiRecommendationCard[] = selections.map((selection) =>
          cardFromSelection(selection, candidateById)
        );
        const cardIds = cards.map((card) => card.product_id);
        discovery.shown_product_ids = pagedShowMore
          ? [...shownBefore, ...cardIds].slice(-30)
          : cardIds;
        if (
          candidates.length > cards.length &&
          !followUpChips.includes("Show more") &&
          followUpChips.length < 5
        ) {
          followUpChips = [...followUpChips, "Show more"];
        }

        await sendText(message);
        for (const card of cards) {
          send({ type: "recommendation", card });
        }
        if (redaction.hadPii) {
          send({ type: "notice", kind: "pii", message: AI_PII_NOTE });
        }
        noticeForDisabled(fallbackLevel, effectiveDisabled);
        send({
          type: "done",
          turn_id: turnId,
          chips: [],
          follow_up_chips: followUpChips,
          requirements: describeRequirementChips(finalConstraints, discovery),
          assumptions,
          clarification_count: discovery.clarification_count,
          question_id: null,
          no_match: null,
          fallback_level: fallbackLevel,
        });

        const topProductIds = cards.map((card) => card.product_id);
        await Promise.all([
          logAiTurnRemote(finalSessionId, {
            turn_id: turnId,
            user_message_redacted: userText,
            assistant_message_redacted: message,
            extracted_constraints: {
              ...finalConstraints,
              _assumptions: assumptions,
              _discovery: discovery,
            } as unknown as Record<string, unknown>,
            filters_applied: candidatesResponse.filters_applied as unknown as Record<
              string,
              unknown
            >,
            candidate_count: candidatesResponse.count,
            candidates: candidates.slice(0, 20).map((candidate) => ({
              product_id: candidate.product_id,
              variant_id: candidate.variant_id,
              rank: candidate.rank,
              score: candidate.score,
              price_paise: candidate.price_paise,
            })),
            top_product_ids: topProductIds,
            prompt_version: prompt?.version ?? config.prompt_version,
            model_id:
              cost.modelRef || (fallbackLevel >= 2 ? "deterministic" : ""),
            fallback_level: fallbackLevel,
            latency_ms: Math.round(performance.now() - startedAt),
            first_token_ms: firstTokenMs,
            tokens_in: cost.tokensIn,
            tokens_out: cost.tokensOut,
            estimated_cost_usd_micros: cost.costMicros,
            error_code: cost.errorCode,
            guardrail_flags: cost.guardrailFlags,
          }),
          bumpAiUsageCounters(
            day,
            cost.tokensIn + cost.tokensOut,
            cost.costMicros
          ),
        ]);
        close();
      } catch (error) {
        console.error("[ai] chat stream failed", error);
        try {
          send({
            type: "error",
            code: "SERVICE_UNAVAILABLE",
            message:
              "Something went wrong while finding matches. Please try again.",
          });
          send({
            type: "done",
            turn_id: turnId,
            chips: [],
            follow_up_chips: [],
            requirements: [],
            assumptions: [],
            clarification_count: priorDiscovery.clarification_count,
            question_id: null,
            no_match: null,
            fallback_level: 2,
          });
        } catch {
          // stream already closed
        }
        close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}


