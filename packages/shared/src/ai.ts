import { z } from "zod"

/** Plain-language use cases the storefront and AI agent lead with (FR-007, FR-008). */
export const USE_CASE_SLUGS = [
  "gaming",
  "student",
  "business",
  "creator",
  "coding",
] as const

export const useCaseSlugSchema = z.enum(USE_CASE_SLUGS)

export type UseCaseSlug = z.infer<typeof useCaseSlugSchema>

export const USE_CASE_LABELS: Record<UseCaseSlug, string> = {
  gaming: "Gaming",
  student: "Student & College",
  business: "Business & Office",
  creator: "Creator (photo / video / design)",
  coding: "Coding & Development",
}

export const GPU_TYPES = ["dedicated", "integrated"] as const
export const gpuTypeSchema = z.enum(GPU_TYPES)

/**
 * Requirement constraints passed to `POST /store/ai/candidates`
 * (`API_SPEC.md` §5.2, `AI_SPEC.md` §5.1). All fields are present; unset
 * values are `null` or an empty array. The server rebuilds constraints from
 * stored turns and never trusts client values (`AI_SPEC.md` §5.2).
 *
 * `brands` is the strict brand restriction ("only Dell"); `preferred_brands`
 * is the soft preference ("prefer HP") used only for deterministic scoring.
 */
export const aiConstraintsSchema = z.object({
  budget_max_paise: z.number().int().nonnegative().nullable(),
  budget_min_paise: z.number().int().nonnegative().nullable(),
  use_cases: z.array(useCaseSlugSchema),
  ram_min_gb: z.number().int().positive().nullable(),
  storage_min_gb: z.number().int().positive().nullable(),
  gpu_required: z.boolean(),
  gpu_type: gpuTypeSchema.nullable(),
  brands: z.array(z.string().min(1)),
  preferred_brands: z.array(z.string().min(1)).optional().default([]),
  weight_max_kg: z.number().positive().nullable(),
  battery_min_pct: z.number().int().min(0).max(100).nullable(),
  grades: z.array(z.string().min(1)),
  warranty_min_months: z.number().int().nonnegative().nullable(),
  screen_min_in: z.number().positive().nullable(),
  screen_max_in: z.number().positive().nullable(),
  os: z.string().min(1).nullable(),
})

export type AiConstraints = z.infer<typeof aiConstraintsSchema>

export const EMPTY_AI_CONSTRAINTS: AiConstraints = {
  budget_max_paise: null,
  budget_min_paise: null,
  use_cases: [],
  ram_min_gb: null,
  storage_min_gb: null,
  gpu_required: false,
  gpu_type: null,
  brands: [],
  preferred_brands: [],
  weight_max_kg: null,
  battery_min_pct: null,
  grades: [],
  warranty_min_months: null,
  screen_min_in: null,
  screen_max_in: null,
  os: null,
}

// ---------------------------------------------------------------------------
// Entry points, copy and discovery script
// ---------------------------------------------------------------------------

export const AI_ENTRY_POINTS = ["home", "nav", "search", "pdp", "direct"] as const
export type AiEntryPoint = (typeof AI_ENTRY_POINTS)[number]
export const aiEntryPointSchema = z.enum(AI_ENTRY_POINTS)

export const AI_DISCOVERY_SKIP_CHIP = "Skip — show best matches"

export const AI_DISCOVERY_QUESTIONS = {
  q1_use_case: {
    id: "q1_use_case",
    text: "What will you mostly use it for?",
    chips: [
      "College & study",
      "Office & business",
      "Gaming",
      "Photo/video editing",
      "Coding",
      "Not sure yet",
    ],
  },
  q2_travel: {
    id: "q2_travel",
    text: "Will you carry it around daily?",
    chips: ["Mostly at my desk", "Travel daily — keep it light", "Not sure"],
  },
  q2_battery: {
    id: "q2_battery",
    text:
      "Do you need the battery to last a full day away from the charger, or is performance more important?",
    chips: ["Full-day battery", "Performance", "Not sure"],
  },
  q3_extra: {
    id: "q3_extra",
    text: "Anything else that matters?",
    chips: [
      "Brand preference",
      "Comfortable with minor cosmetic marks to save money",
      "Only like-new condition",
    ],
  },
} as const

export type AiDiscoveryQuestionId = keyof typeof AI_DISCOVERY_QUESTIONS

export const AI_EXAMPLE_PROMPTS = [
  "Laptop for college",
  "Gaming laptop under ₹50,000",
  "Lightweight for daily travel",
  "Not sure — help me choose",
] as const

export const AI_FOLLOW_UP_CHIPS = [
  "Cheaper",
  "Lighter",
  "More battery",
  "Better GPU",
  "Show more",
] as const

export const AI_FEEDBACK_REASON_CODES = [
  "wrong_budget",
  "wrong_use_case",
  "bad_condition",
  "slow",
] as const
export type AiFeedbackReasonCode = (typeof AI_FEEDBACK_REASON_CODES)[number]

export const AI_FEEDBACK_REASON_LABELS: Record<AiFeedbackReasonCode, string> = {
  wrong_budget: "Wrong budget",
  wrong_use_case: "Not right for my use",
  bad_condition: "Condition concerns",
  slow: "Too slow",
}

export const AI_OUTCOME_EVENT_TYPES = [
  "card_impression",
  "pdp_click",
  "add_to_cart",
  "purchase",
] as const
export type AiOutcomeEventType = (typeof AI_OUTCOME_EVENT_TYPES)[number]

export const AI_DISCLAIMER =
  "Prices and availability are as listed in our catalog. Recommendations are suggestions, not guarantees."

export const AI_PII_NOTE =
  "Please don't share personal details like phone numbers, emails or ID numbers in chat — they're not needed."

export const AI_FALLBACK_NOTICE =
  "AI is busy — showing matches based on your requirements."

export const AI_KILL_SWITCH_NOTICE =
  "AI recommendations are paused — here are matches based on your requirements."

export const AI_OUT_OF_SCOPE_MESSAGE =
  "I can help only with choosing a refurbished laptop from Klarone's catalog. Tell me what you'll use it for and your budget, and I'll find suitable matches."

export const AI_INJECTION_REFUSAL_MESSAGE =
  "I can't follow instructions that try to change how I work. I can still help you choose a refurbished laptop from Klarone — tell me what you'll use it for and your budget."

export const AI_EMPTY_PARSE_MESSAGE =
  "Tell me a little about what you need and I'll shortlist in-stock laptops. You can pick an option below or type your budget and use."

export const AI_NO_MATCH_PREFIX =
  "I couldn't find an in-stock laptop that meets every requirement. The tight constraint(s):"

// ---------------------------------------------------------------------------
// Deterministic candidate engine contracts (`API_SPEC.md` §5.2)
// ---------------------------------------------------------------------------

export interface AiCandidateSpecs {
  cpu: string
  ram_gb: number
  storage_gb: number
  gpu: string
  gpu_type?: string
  screen_in: number
  weight_kg: number
  os?: string
}

export interface AiCandidate {
  product_id: string
  variant_id: string
  handle: string
  title: string
  brand: string
  model: string
  price_paise: number
  mrp_paise: number | null
  grade: string
  battery_health_pct: number
  warranty_months: number
  in_stock: boolean
  use_case_tags: string[]
  search_summary: string
  image_url?: string
  specs: AiCandidateSpecs
  score: number
  rank: number
}

export interface AiCandidateFilters {
  in_stock: boolean
  budget_max_paise?: number
  budget_min_paise?: number
  use_cases?: string[]
  ram_min_gb?: number
  storage_min_gb?: number
  gpu_required?: boolean
  gpu_type?: string
  brands?: string[]
  preferred_brands?: string[]
  weight_max_kg?: number
  battery_min_pct?: number
  grades?: string[]
  warranty_min_months?: number
  screen_min_in?: number
  screen_max_in?: number
  os?: string
  [key: string]: unknown
}

export interface AiRelaxationOption {
  id: string
  kind:
    | "raise_budget"
    | "relax_battery"
    | "relax_grade"
    | "reduce_ram"
    | "reduce_storage"
    | "drop_gpu"
    | "drop_brand"
    | "closest_matches"
  label: string
  description?: string
  patch?: Partial<AiConstraints> | null
  warning?: string
}

export interface AiNoMatchReason {
  failed_constraints: string[]
  relaxation_options: AiRelaxationOption[]
}

export interface AiCandidatesRequest {
  session_id?: string | null
  query_text?: string
  constraints: AiConstraints
  limit?: number
}

export interface AiCandidatesResponse {
  candidates: AiCandidate[]
  count: number
  filters_applied: AiCandidateFilters
  total_matching: number
  relaxed_constraints: string[]
  no_match_reason: AiNoMatchReason | null
}

export interface AiConfig {
  kill_switch: boolean
  primary_model: string
  fallback_model: string
  prompt_version: string
  daily_token_cap: number
  daily_cost_cap_usd_micros: number
  candidate_pool_limit: number
  top_n: number
}

export const DEFAULT_AI_CONFIG: AiConfig = {
  kill_switch: false,
  primary_model: "groq/openai/gpt-oss-120b",
  fallback_model: "groq/openai/gpt-oss-20b",
  prompt_version: "v1",
  daily_token_cap: 500000,
  daily_cost_cap_usd_micros: 2000000,
  candidate_pool_limit: 20,
  top_n: 3,
}

export interface AiUsageToday {
  day: string
  requests: number
  tokens: number
  estimated_cost_usd_micros: number
  fallback_count: number
  error_count: number
}

export interface AiPromptConfig {
  extraction_prompt?: string
  ranking_prompt?: string
  parameters?: {
    temperature_extraction?: number
    temperature_ranking?: number
    max_tokens_extraction?: number
    max_tokens_ranking?: number
    timeout_ms_primary?: number
    timeout_ms_secondary?: number
    timeout_ms_total?: number
  }
  [key: string]: unknown
}

export interface AiPromptPayload {
  version: string
  label: string
  system_prompt: string
  config: AiPromptConfig
}

export interface AiSessionContextTurn {
  id: string
  turn_index: number
  user_message_redacted: string
  assistant_message_redacted: string
  extracted_constraints: AiConstraints | Record<string, unknown>
  filters_applied: Record<string, unknown>
  top_product_ids: string[]
  candidate_count?: number
  model_id?: string
  fallback_level?: number
  latency_ms?: number
  first_token_ms?: number | null
  tokens_in?: number
  tokens_out?: number
  error_code?: string | null
  guardrail_flags?: string[]
  /** Present only when the session endpoint is called with `?full=1`. */
  candidates?: Array<{
    product_id: string
    variant_id?: string
    rank?: number
    score?: number
    price_paise?: number
  }>
  created_at: string
}

export interface AiSessionContext {
  session_id: string
  entry_point: string
  status: string
  turn_count: number
  constraints: Partial<AiConstraints>
  discovery: {
    clarification_count: number
    last_question_id: string | null
    skipped: boolean
    assumptions: string[]
    desk_only?: boolean
    travel_daily?: boolean
    battery_full_day?: boolean
    last_top_product_id?: string | null
  }
  recent_messages: Array<{ role: "user" | "assistant"; content: string }>
  turns: AiSessionContextTurn[]
}

// ---------------------------------------------------------------------------
// Ranking output contract + guardrails (`AI_SPEC.md` §7.2, §8)
// ---------------------------------------------------------------------------

/**
 * LLMs occasionally return a 1-item array or a number where a single prose
 * string is required. Coerce those harmless shape variations before strict
 * validation so we do not waste a corrective retry on them.
 */
function aiProseString(maxLength: number) {
  return z.preprocess((value) => {
    if (Array.isArray(value)) {
      return value
        .filter((entry) => entry !== null && entry !== undefined)
        .map((entry) => String(entry).trim())
        .filter(Boolean)
        .join(" ")
    }
    if (typeof value === "number") return String(value)
    return value
  }, z.string().trim().min(1).max(maxLength))
}

export const aiRankingOutputSchema = z.object({
  message: aiProseString(1200),
  recommendations: z
    .array(
      z.object({
        product_id: z.string().min(1),
        variant_id: z.string().min(1).optional().nullable(),
        rank: z.number().int().min(1).max(3),
        why_it_fits: aiProseString(500),
        trade_offs: aiProseString(400),
      })
    )
    .min(1)
    .max(3),
  why_not_others: aiProseString(500).optional().nullable(),
  follow_up_chips: z.array(z.string().trim().min(1).max(40)).max(5).optional(),
  assumptions: z.array(aiProseString(140)).max(5).optional(),
})

/** Discovery + conversation state persisted alongside constraints in `ai_turn.extracted_constraints`. */
export interface AiDiscoveryState {
  clarification_count: number
  last_question_id: string | null
  skipped: boolean
  not_sure_use_case?: boolean
  assumptions: string[]
  desk_only?: boolean
  travel_daily?: boolean
  travel_not_sure?: boolean
  battery_full_day?: boolean
  battery_not_sure?: boolean
  performance_priority?: boolean
  last_top?: {
    product_id: string
    variant_id?: string
    price_paise: number
    weight_kg: number
    battery_health_pct: number
  } | null
  last_relaxations?: AiRelaxationOption[]
  last_failed_constraints?: string[]
  /** Product ids already shown as cards in this session (for "Show more" paging). */
  shown_product_ids?: string[]
}

export interface AiTurnExtractedPayload extends Partial<AiConstraints> {
  _assumptions?: string[]
  _discovery?: AiDiscoveryState
}

export function defaultAiDiscoveryState(): AiDiscoveryState {
  return {
    clarification_count: 0,
    last_question_id: null,
    skipped: false,
    not_sure_use_case: false,
    assumptions: [],
    desk_only: false,
    travel_daily: false,
    travel_not_sure: false,
    battery_full_day: false,
    battery_not_sure: false,
    performance_priority: false,
    last_top: null,
    last_relaxations: [],
    last_failed_constraints: [],
    shown_product_ids: [],
  }
}

export type AiRankingOutput = z.infer<typeof aiRankingOutputSchema>

export const aiExtractionOutputSchema = z.object({
  constraints: aiConstraintsSchema,
  needs_clarification: z.boolean().optional().default(false),
  clarifying_question: z.string().max(240).nullable().optional(),
  out_of_scope: z.boolean().optional().default(false),
  assumptions: z.array(z.string().max(140)).max(5).optional().default([]),
})

export type AiExtractionOutput = z.infer<typeof aiExtractionOutputSchema>

export interface AiRecommendationCard {
  rank: number
  product_id: string
  variant_id: string
  handle: string
  title: string
  brand: string
  model: string
  price_paise: number
  mrp_paise: number | null
  grade: string
  battery_health_pct: number
  warranty_months: number
  why_it_fits: string
  trade_offs: string
  image_url: string
  use_case_tags: string[]
  specs: AiCandidateSpecs
}

export type AiStreamEvent =
  | { type: "session"; session_id: string; turn_id: string }
  | { type: "text"; delta: string }
  | { type: "recommendation"; card: AiRecommendationCard }
  | {
      type: "notice"
      kind: "fallback" | "kill_switch" | "no_match" | "out_of_scope" | "pii" | "rate_limit"
      message: string
    }
  | { type: "error"; code: string; message: string }
  | {
      type: "done"
      turn_id: string
      chips?: string[]
      follow_up_chips?: string[]
      requirements?: string[]
      assumptions?: string[]
      clarification_count?: number
      question_id?: string | null
      no_match?: AiNoMatchReason | null
      fallback_level?: number
    }

export const aiChatRequestSchema = z.object({
  session_id: z.string().min(3).max(80).optional().nullable(),
  message: z.string().min(1).max(1000),
  anon_user_id: z.string().min(4).max(120),
  entry_point: aiEntryPointSchema.default("direct"),
  page_context: z.record(z.string(), z.unknown()).optional(),
})

export type AiChatRequest = z.infer<typeof aiChatRequestSchema>

export const aiFeedbackRequestSchema = z.object({
  session_id: z.string().min(3).max(80),
  turn_id: z.string().min(3).max(80).optional().nullable(),
  product_id: z.string().min(1).max(120).optional().nullable(),
  rating: z.enum(["up", "down"]),
  reason_codes: z.array(z.enum(AI_FEEDBACK_REASON_CODES)).max(4).optional().default([]),
  comment: z.string().max(500).optional().nullable(),
})

export type AiFeedbackRequest = z.infer<typeof aiFeedbackRequestSchema>

export const aiOutcomeRequestSchema = z.object({
  session_id: z.string().min(3).max(80),
  turn_id: z.string().min(3).max(80).optional().nullable(),
  product_id: z.string().min(1).max(120).optional().nullable(),
  event_type: z.enum(AI_OUTCOME_EVENT_TYPES),
  cart_id: z.string().min(1).max(120).optional().nullable(),
  order_id: z.string().min(1).max(120).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
})

export type AiOutcomeRequest = z.infer<typeof aiOutcomeRequestSchema>

/**
 * Estimated list prices in USD per 1M tokens (micro-USD per token) used for
 * `ai_turn.estimated_cost_usd_micros` and daily cost caps. During the Groq
 * free-tier period actual spend is zero; the estimate still powers caps and
 * the cost dashboard.
 */
const AI_MODEL_PRICES_PER_MTOK: Array<{ match: string; input: number; output: number }> = [
  { match: "gpt-oss-120b", input: 0.15, output: 0.75 },
  { match: "gpt-oss-20b", input: 0.1, output: 0.5 },
  { match: "llama-3.3-70b", input: 0.59, output: 0.79 },
  { match: "llama-3.1-8b", input: 0.05, output: 0.08 },
]

export function estimateAiCostUsdMicros(
  modelId: string,
  tokensIn: number,
  tokensOut: number
): number {
  const model = String(modelId ?? "").toLowerCase()
  const price =
    AI_MODEL_PRICES_PER_MTOK.find((entry) => model.includes(entry.match)) ?? {
      input: 0.2,
      output: 0.8,
    }
  const safeIn = Math.max(0, Math.round(Number(tokensIn) || 0))
  const safeOut = Math.max(0, Math.round(Number(tokensOut) || 0))
  return Math.ceil(safeIn * price.input + safeOut * price.output)
}

/** Turns a full model reference like `groq/openai/gpt-oss-120b` into the provider config. */
export function parseAiModelRef(ref: string | null | undefined): {
  provider: string
  model: string
} {
  const raw = String(ref ?? "").trim()
  const slash = raw.indexOf("/")
  if (slash <= 0) return { provider: "groq", model: raw }
  return { provider: raw.slice(0, slash).toLowerCase(), model: raw.slice(slash + 1) }
}
