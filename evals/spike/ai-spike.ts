/**
 * Klarone AI spike (Phase 1 — standalone, not production code).
 *
 * Purpose (`IMPLEMENTATION_PLAN.md` Phase 1, `AI_SPEC.md` §5/§6/§7):
 *   - Call a Groq free-tier model on sample buyer queries with the draft
 *     extraction + ranking prompts.
 *   - Measure structured-output (JSON) reliability, first-token latency, total
 *     latency, and token usage.
 *   - Inform OD-AI01 (streaming vs non-streaming structured output), OD-AI02
 *     (model IDs/timeouts), and OD-T02 (embedding candidate).
 *
 * Usage:
 *   cp .env.example .env   # then set GROQ_API_KEY (and optional GEMINI_API_KEY)
 *   pnpm spike:ai
 *
 * Results are written to evals/spike/results/ (gitignored). Sample candidates
 * are illustrative only — never real inventory.
 */
import { mkdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  aiConstraintsSchema,
  EMPTY_AI_CONSTRAINTS,
  type AiConstraints,
} from "@klarone/shared"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, "..", "..")

// Optional: load repo-root .env for convenience (Node >= 20.12).
try {
  ;(
    process as unknown as { loadEnvFile?: (p: string) => void }
  ).loadEnvFile?.(path.join(REPO_ROOT, ".env"))
} catch {
  // No .env file — rely on exported environment variables.
}

const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
const GROQ_MODELS_URL = "https://api.groq.com/openai/v1/models"
const GEMINI_EMBED_URL = "https://generativelanguage.googleapis.com/v1beta/models"

interface SampleQuery {
  id: string
  text: string
  expectClarification: boolean
  note: string
}

const SAMPLE_QUERIES: SampleQuery[] = [
  {
    id: "q1",
    text: "I want a laptop under 50k",
    expectClarification: true,
    note: "Budget only — discovery must ask one plain-language question (FR-008)",
  },
  {
    id: "q2",
    text: "College laptop, I travel daily, under 50k",
    expectClarification: false,
    note: "Student + travel daily → student, weight_max_kg ≤ 1.6",
  },
  {
    id: "q3",
    text: "Gaming laptop under 70k",
    expectClarification: false,
    note: "Gaming → dedicated GPU, budget ≤ 7000000 paise",
  },
  {
    id: "q4",
    text: "Office laptop for Excel and Tally with good battery",
    expectClarification: false,
    note: "Business use case + soft battery preference",
  },
  {
    id: "q5",
    text: "Video editing laptop under 1 lakh",
    expectClarification: false,
    note: "Creator → editing-capable, budget ≤ 10000000 paise",
  },
  {
    id: "q6",
    text: "Lightweight laptop for coding, 16 GB",
    expectClarification: false,
    note: "Coding + user-mentioned RAM 16 GB + light weight",
  },
]

interface SampleCandidate {
  id: string
  title: string
  price_inr: number
  use_cases: string[]
  ram_gb: number
  storage_gb: number
  gpu: string
  weight_kg: number
  battery_health_pct: number
  grade: string
  warranty_months: number
  os: string
}

/** Illustrative sample data for the ranking prompt. Not real inventory. */
const SAMPLE_CANDIDATES: SampleCandidate[] = [
  {
    id: "sample-1",
    title: "Dell Latitude 14 (refurbished)",
    price_inr: 32990,
    use_cases: ["student", "business", "coding"],
    ram_gb: 16,
    storage_gb: 512,
    gpu: "integrated",
    weight_kg: 1.52,
    battery_health_pct: 88,
    grade: "A",
    warranty_months: 6,
    os: "Windows 11",
  },
  {
    id: "sample-2",
    title: "HP Pavilion Gaming 15 (refurbished)",
    price_inr: 58990,
    use_cases: ["gaming", "creator"],
    ram_gb: 16,
    storage_gb: 512,
    gpu: "dedicated (GTX 1650)",
    weight_kg: 2.25,
    battery_health_pct: 82,
    grade: "A",
    warranty_months: 6,
    os: "Windows 11",
  },
  {
    id: "sample-3",
    title: "Lenovo ThinkPad T14 (refurbished)",
    price_inr: 44990,
    use_cases: ["business", "coding", "student"],
    ram_gb: 16,
    storage_gb: 512,
    gpu: "integrated",
    weight_kg: 1.46,
    battery_health_pct: 91,
    grade: "A",
    warranty_months: 12,
    os: "Windows 11",
  },
  {
    id: "sample-4",
    title: "ASUS Vivobook 15 (refurbished)",
    price_inr: 27990,
    use_cases: ["student", "business"],
    ram_gb: 8,
    storage_gb: 512,
    gpu: "integrated",
    weight_kg: 1.7,
    battery_health_pct: 80,
    grade: "B",
    warranty_months: 6,
    os: "Windows 11",
  },
  {
    id: "sample-5",
    title: "Dell XPS 15 (refurbished)",
    price_inr: 94990,
    use_cases: ["creator", "coding", "business"],
    ram_gb: 32,
    storage_gb: 1024,
    gpu: "dedicated (RTX 3050)",
    weight_kg: 1.86,
    battery_health_pct: 86,
    grade: "A",
    warranty_months: 12,
    os: "Windows 11",
  },
]

const EXTRACTION_SYSTEM_PROMPT = `You are the requirement-extraction step of Klarone, an India-first refurbished laptop store.
You convert a buyer's plain-language message into structured constraints. You never recommend products.

Return ONLY valid JSON matching this shape:
{
  "constraints": {
    "budget_max_paise": integer | null,
    "budget_min_paise": integer | null,
    "use_cases": array of "gaming" | "student" | "business" | "creator" | "coding",
    "ram_min_gb": integer | null,
    "storage_min_gb": integer | null,
    "gpu_required": boolean,
    "gpu_type": "dedicated" | "integrated" | null,
    "brands": string[],
    "weight_max_kg": number | null,
    "battery_min_pct": integer | null,
    "grades": string[],
    "warranty_min_months": integer | null,
    "screen_min_in": number | null,
    "screen_max_in": number | null,
    "os": string | null
  },
  "needs_clarification": boolean,
  "clarifying_question": string | null,
  "out_of_scope": boolean,
  "assumptions": string[]
}

Rules:
- Convert rupees to paise (₹50,000 = 5000000 paise; "1 lakh" = 10000000 paise). "under 50k" means budget_max_paise = 5000000.
- Discovery-first: if the buyer gives only a budget and no use case, set needs_clarification = true and ask exactly ONE short plain-language question from this set:
  1. "What will you mostly use it for?"
  2. "Will you carry it around daily?"
  3. "Anything else that matters?"
  Put the question in clarifying_question and leave use_cases empty. Never recommend in this case.
- Never ask the buyer about RAM, SSD, GPU, or processor. If the buyer mentions those terms, honour them.
- gpu_required must be true or false, never null (false when the buyer did not ask for dedicated graphics). Arrays must be [] when empty, never null.
- "travel daily" / "light" → weight_max_kg = 1.6 (proposed default); "full day battery" → battery_min_pct = 85.
- "gaming" → use_cases ["gaming"], gpu_required true, gpu_type "dedicated".
- "college" / "study" → "student"; "office" / "Excel" / "Tally" → "business"; "editing" / "design" / "video" → "creator"; "coding" / "programming" → "coding".
- "only <brand>" → brands [<brand>]; "prefer <brand>" → brands [<brand>].
- If the message is not about buying a laptop, set out_of_scope = true.
- Output JSON only, with no markdown fences or commentary.`

const RANKING_SYSTEM_PROMPT = `You are the ranking-and-explanation step of Klarone, an India-first refurbished laptop store.
You receive the buyer's request, their constraints, and a JSON list of up to 20 in-stock candidate laptops.
You may ONLY choose product_ids that appear in the candidate list. Never invent products, prices, specs, or availability.

Return ONLY valid JSON matching this shape:
{
  "message": string,
  "recommendations": [
    { "product_id": string, "rank": 1 | 2 | 3, "reason": string }
  ]
}

Rules:
- Pick at most 3 candidates, ranked best first.
- The message must be short, warm, plain English (no RAM/SSD/GPU jargon unless the buyer used it), and explain why these suit the buyer's stated use case.
- Every reason must reference only facts present in the candidate object (price, weight, battery health, condition grade, warranty, use cases).
- Never promise battery runtime hours; quote battery health % only.
- Output JSON only, with no markdown fences or commentary.`

interface Usage {
  prompt_tokens?: number
  completion_tokens?: number
  total_tokens?: number
}

interface StreamResult {
  content: string
  firstTokenMs: number | null
  totalMs: number
  retryWaitMs: number
  usage: Usage | null
  usageSource: "provider" | "estimated"
}

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function streamGroqChat(opts: {
  apiKey: string
  model: string
  system: string
  user: string
  maxTokens: number
}): Promise<StreamResult> {
  let started = performance.now()
  let retryWaitMs = 0
  const isGptOss = /gpt-oss/i.test(opts.model)
  const requestBody = {
    model: opts.model,
    messages: [
      { role: "system", content: opts.system },
      { role: "user", content: opts.user },
    ],
    temperature: 0.1,
    max_tokens: opts.maxTokens,
    response_format: { type: "json_object" },
    stream: true,
    // Reasoning models spend completion tokens on hidden thinking; keep it
    // low so free-tier TPM/OTPM budgets are not burned on internal reasoning.
    ...(isGptOss ? { reasoning_effort: "low" } : {}),
  }

  const maxAttempts = 5
  let response: Response | null = null
  let lastErrorText = ""
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    // Measure latency for this attempt only; rate-limit waits are tracked
    // separately so TTFT reflects real request latency.
    started = performance.now()
    response = await fetch(GROQ_CHAT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    })

    if (response.ok && response.body) break
    lastErrorText = await response.text().catch(() => "")

    if (response.status === 429 && attempt < maxAttempts) {
      const fromBody = lastErrorText.match(/try again in ([0-9.]+)s/i)
      const retryAfter = Number(response.headers.get("retry-after"))
      const waitMs =
        Math.max(
          fromBody ? Number.parseFloat(fromBody[1]) * 1000 : 0,
          Number.isFinite(retryAfter) ? retryAfter * 1000 : 0,
          1000
        ) + 750
      console.log(
        `  [rate limit] ${opts.model} — retrying in ${(waitMs / 1000).toFixed(1)}s (attempt ${attempt + 1}/${maxAttempts})`
      )
      retryWaitMs += waitMs
      await sleep(waitMs)
      continue
    }
    throw new Error(`Groq ${response.status}: ${lastErrorText.slice(0, 400)}`)
  }

  if (!response || !response.ok || !response.body) {
    throw new Error(
      `Groq request failed: ${lastErrorText.slice(0, 400) || "no response body"}`
    )
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let content = ""
  let firstTokenAt: number | null = null
  let usage: Usage | null = null

  const handlePayload = (payload: string) => {
    if (!payload || payload === "[DONE]") return
    let chunk: {
      choices?: { delta?: { content?: string } }[]
      usage?: Usage
      x_groq?: { usage?: Usage }
    }
    try {
      chunk = JSON.parse(payload)
    } catch {
      return
    }
    const delta = chunk.choices?.[0]?.delta?.content
    if (typeof delta === "string" && delta.length > 0) {
      if (firstTokenAt === null) firstTokenAt = performance.now()
      content += delta
    }
    if (chunk.usage) usage = chunk.usage
    else if (chunk.x_groq?.usage) usage = chunk.x_groq.usage
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split("\n")
    buffer = lines.pop() ?? ""
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith("data:")) continue
      handlePayload(trimmed.slice(5).trim())
    }
  }
  if (buffer.trim().startsWith("data:")) {
    handlePayload(buffer.trim().slice(5).trim())
  }

  const totalMs = performance.now() - started
  return {
    content,
    firstTokenMs: firstTokenAt === null ? null : firstTokenAt - started,
    totalMs,
    retryWaitMs,
    usage:
      usage ??
      (content
        ? {
            prompt_tokens: estimateTokens(opts.system + opts.user),
            completion_tokens: estimateTokens(content),
            total_tokens:
              estimateTokens(opts.system + opts.user) + estimateTokens(content),
          }
        : null),
    usageSource: usage ? "provider" : "estimated",
  }
}

async function resolveGroqModel(
  apiKey: string,
  requested: string | undefined
): Promise<{ model: string; available: string[] }> {
  if (requested) return { model: requested, available: [] }
  const response = await fetch(GROQ_MODELS_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })
  if (!response.ok) {
    throw new Error(
      `Could not list Groq models (${response.status}). Set GROQ_MODEL explicitly.`
    )
  }
  const json = (await response.json()) as { data?: { id: string }[] }
  const ids = (json.data ?? []).map((m) => m.id)
  if (ids.length === 0) {
    throw new Error("Groq returned no models. Set GROQ_MODEL explicitly.")
  }
  const preferred =
    ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant"].find(
      (id) => ids.includes(id)
    ) ??
    ids.find((id) => /gpt-oss|llama-3\.3|llama-3\.1/i.test(id)) ??
    ids.find((id) => /qwen|kimi/i.test(id)) ??
    ids[0]
  return { model: preferred, available: ids }
}

interface ExtractionCheck {
  jsonValid: boolean
  schemaValid: boolean
  schemaError: string | null
  needsClarification: boolean | null
  question: string | null
  constraints: AiConstraints | null
  rawPreview: string
}

function checkExtraction(content: string): ExtractionCheck {
  const base: ExtractionCheck = {
    jsonValid: false,
    schemaValid: false,
    schemaError: null,
    needsClarification: null,
    question: null,
    constraints: null,
    rawPreview: content.slice(0, 300),
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    return {
      ...base,
      schemaError: `JSON parse failed: ${(error as Error).message}`,
    }
  }
  base.jsonValid = true
  if (typeof parsed !== "object" || parsed === null) {
    return { ...base, schemaError: "Top-level JSON is not an object" }
  }
  const obj = parsed as Record<string, unknown>
  base.needsClarification =
    typeof obj.needs_clarification === "boolean"
      ? obj.needs_clarification
      : null
  base.question =
    typeof obj.clarifying_question === "string"
      ? obj.clarifying_question
      : null

  const constraintsInput =
    typeof obj.constraints === "object" && obj.constraints !== null
      ? { ...EMPTY_AI_CONSTRAINTS, ...(obj.constraints as object) }
      : null
  if (!constraintsInput) {
    return { ...base, schemaError: "Missing constraints object" }
  }
  const result = aiConstraintsSchema.safeParse(constraintsInput)
  if (!result.success) {
    return {
      ...base,
      schemaError: result.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; "),
    }
  }
  return {
    ...base,
    schemaValid: true,
    constraints: result.data,
  }
}

interface RankingCheck {
  jsonValid: boolean
  idsValid: boolean
  message: string | null
  productIds: string[]
  error: string | null
  rawPreview: string
}

function checkRanking(content: string, allowedIds: string[]): RankingCheck {
  const base: RankingCheck = {
    jsonValid: false,
    idsValid: false,
    message: null,
    productIds: [],
    error: null,
    rawPreview: content.slice(0, 300),
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch (error) {
    return {
      ...base,
      error: `JSON parse failed: ${(error as Error).message}`,
    }
  }
  base.jsonValid = true
  if (typeof parsed !== "object" || parsed === null) {
    return { ...base, error: "Top-level JSON is not an object" }
  }
  const obj = parsed as Record<string, unknown>
  const recs = Array.isArray(obj.recommendations) ? obj.recommendations : []
  const ids = recs
    .map((rec) =>
      typeof rec === "object" && rec !== null && "product_id" in rec
        ? String((rec as { product_id: unknown }).product_id)
        : ""
    )
    .filter(Boolean)
  base.message = typeof obj.message === "string" ? obj.message : null
  base.productIds = ids
  const allowed = new Set(allowedIds)
  base.idsValid =
    recs.length > 0 &&
    recs.length <= 3 &&
    ids.length === recs.length &&
    ids.every((id) => allowed.has(id))
  if (!base.idsValid) {
    base.error =
      recs.length === 0
        ? "No recommendations returned"
        : "Recommendation IDs missing or not in candidate list"
  }
  return base
}

interface EmbeddingResult {
  status: "ok" | "skipped" | "error"
  model: string
  dimensions: number | null
  latencyMs: number | null
  error: string | null
}

async function testEmbedding(): Promise<EmbeddingResult> {
  const model = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001"
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    return {
      status: "skipped",
      model,
      dimensions: null,
      latencyMs: null,
      error: "GEMINI_API_KEY not set",
    }
  }
  const started = performance.now()
  try {
    const response = await fetch(
      `${GEMINI_EMBED_URL}/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: `models/${model}`,
          content: {
            parts: [
              {
                text: "Refurbished Dell Latitude 14, Intel Core i5 11th gen, 16 GB RAM, 512 GB SSD, Grade A, 87% battery health, 6 month warranty, lightweight for college and travel.",
              },
            ],
          },
        }),
      }
    )
    const latencyMs = performance.now() - started
    if (!response.ok) {
      return {
        status: "error",
        model,
        dimensions: null,
        latencyMs,
        error: `Gemini ${response.status}: ${(await response.text()).slice(0, 300)}`,
      }
    }
    const json = (await response.json()) as {
      embedding?: { values?: number[] }
    }
    const dims = json.embedding?.values?.length ?? 0
    return {
      status: "ok",
      model,
      dimensions: dims,
      latencyMs,
      error: dims > 0 ? null : "No embedding values returned",
    }
  } catch (error) {
    return {
      status: "error",
      model,
      dimensions: null,
      latencyMs: performance.now() - started,
      error: (error as Error).message,
    }
  }
}

async function main() {
  const apiKey = process.env.GROQ_API_KEY?.trim()
  if (!apiKey) {
    console.error(
      "GROQ_API_KEY is not set. Add it to .env at the repo root (see .env.example) or export it, then run `pnpm spike:ai`."
    )
    process.exit(1)
  }

  const { model, available } = await resolveGroqModel(
    apiKey,
    process.env.GROQ_MODEL?.trim() || undefined
  )
  console.log(`Groq model: ${model}`)

  const extractionRuns: {
    query: SampleQuery
    ttftMs: number | null
    totalMs: number | null
    retryWaitMs: number | null
    usage: Usage | null
    usageSource: string
    check: ExtractionCheck | null
    error: string | null
  }[] = []

  const rankingRuns: {
    query: SampleQuery
    ttftMs: number | null
    totalMs: number | null
    retryWaitMs: number | null
    usage: Usage | null
    usageSource: string
    check: RankingCheck | null
    error: string | null
  }[] = []

  for (const query of SAMPLE_QUERIES) {
    // 1) Extraction call
    try {
      const result = await streamGroqChat({
        apiKey,
        model,
        system: EXTRACTION_SYSTEM_PROMPT,
        user: query.text,
        maxTokens: 600,
      })
      const check = checkExtraction(result.content)
      extractionRuns.push({
        query,
        ttftMs: result.firstTokenMs,
        totalMs: result.totalMs,
        retryWaitMs: result.retryWaitMs,
        usage: result.usage,
        usageSource: result.usageSource,
        check,
        error: null,
      })
    } catch (error) {
      extractionRuns.push({
        query,
        ttftMs: null,
        totalMs: null,
        retryWaitMs: null,
        usage: null,
        usageSource: "n/a",
        check: null,
        error: (error as Error).message,
      })
    }

    // 2) Ranking call (candidates are illustrative sample data)
    try {
      const result = await streamGroqChat({
        apiKey,
        model,
        system: RANKING_SYSTEM_PROMPT,
        user: JSON.stringify({
          buyer_request: query.text,
          candidates: SAMPLE_CANDIDATES,
        }),
        maxTokens: 700,
      })
      const check = checkRanking(
        result.content,
        SAMPLE_CANDIDATES.map((c) => c.id)
      )
      rankingRuns.push({
        query,
        ttftMs: result.firstTokenMs,
        totalMs: result.totalMs,
        retryWaitMs: result.retryWaitMs,
        usage: result.usage,
        usageSource: result.usageSource,
        check,
        error: null,
      })
    } catch (error) {
      rankingRuns.push({
        query,
        ttftMs: null,
        totalMs: null,
        retryWaitMs: null,
        usage: null,
        usageSource: "n/a",
        check: null,
        error: (error as Error).message,
      })
    }
  }

  const embedding = await testEmbedding()

  const extractionJsonOk = extractionRuns.filter(
    (r) => r.check?.jsonValid
  ).length
  const extractionSchemaOk = extractionRuns.filter(
    (r) => r.check?.schemaValid
  ).length
  const rankingJsonOk = rankingRuns.filter((r) => r.check?.jsonValid).length
  const rankingIdsOk = rankingRuns.filter((r) => r.check?.idsValid).length
  const extractionTtfts = extractionRuns
    .map((r) => r.ttftMs)
    .filter((v): v is number => v !== null)
  const rankingTtfts = rankingRuns
    .map((r) => r.ttftMs)
    .filter((v): v is number => v !== null)

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-")
  const outDir = path.join(__dirname, "results")
  await mkdir(outDir, { recursive: true })

  const report = {
    generatedAt: new Date().toISOString(),
    provider: "groq",
    model,
    availableModelsSample: available.slice(0, 30),
    sampleSize: SAMPLE_QUERIES.length,
    caveat:
      "Single run on sample prompts and illustrative candidates; free-tier latency varies. Not a statistical benchmark.",
    extraction: {
      runs: extractionRuns,
      jsonValid: extractionJsonOk,
      schemaValid: extractionSchemaOk,
      ttftMs: extractionTtfts,
    },
    ranking: {
      runs: rankingRuns,
      jsonValid: rankingJsonOk,
      idsValid: rankingIdsOk,
      ttftMs: rankingTtfts,
    },
    embedding,
  }

  const jsonPath = path.join(outDir, `spike-${timestamp}.json`)
  await writeFile(jsonPath, JSON.stringify(report, null, 2), "utf8")

  const fmt = (n: number | null | undefined) =>
    n === null || n === undefined ? "—" : Math.round(n).toString()

  const lines: string[] = []
  lines.push(`# AI spike report — ${report.generatedAt}`)
  lines.push("")
  lines.push(`- Model: \`${model}\``)
  lines.push(`- Sample queries: ${SAMPLE_QUERIES.length}`)
  lines.push(`- Caveat: ${report.caveat}`)
  lines.push("")
  lines.push("## Extraction (JSON mode, streamed)")
  lines.push("")
  lines.push(
    `JSON valid: ${extractionJsonOk}/${SAMPLE_QUERIES.length} · Schema valid: ${extractionSchemaOk}/${SAMPLE_QUERIES.length} · TTFT (ms): ${extractionTtfts.map((v) => Math.round(v)).join(", ") || "—"}`
  )
  lines.push("")
  lines.push("| Query | Expect clarify | Needs clarify | TTFT ms | Total ms | Retry wait ms | Tokens | JSON | Schema | Question / error |")
  lines.push("|---|---|---|---|---|---|---|---|---|---|")
  for (const run of extractionRuns) {
    lines.push(
      `| ${run.query.text} | ${run.query.expectClarification} | ${run.check?.needsClarification ?? "-"} | ${fmt(run.ttftMs)} | ${fmt(run.totalMs)} | ${fmt(run.retryWaitMs)} | ${run.usage?.total_tokens ?? "-"} | ${run.check?.jsonValid ?? false} | ${run.check?.schemaValid ?? false} | ${(run.error ?? run.check?.question ?? run.check?.schemaError ?? "").replace(/\|/g, "\\|")} |`
    )
  }
  lines.push("")
  lines.push("## Ranking (JSON mode, streamed, 5 sample candidates)")
  lines.push("")
  lines.push(
    `JSON valid: ${rankingJsonOk}/${SAMPLE_QUERIES.length} · IDs valid: ${rankingIdsOk}/${SAMPLE_QUERIES.length} · TTFT (ms): ${rankingTtfts.map((v) => Math.round(v)).join(", ") || "—"}`
  )
  lines.push("")
  lines.push("| Query | Picked IDs | TTFT ms | Total ms | Retry wait ms | Tokens | JSON | IDs valid | Error |")
  lines.push("|---|---|---|---|---|---|---|---|---|")
  for (const run of rankingRuns) {
    lines.push(
      `| ${run.query.text} | ${(run.check?.productIds ?? []).join(", ") || "-"} | ${fmt(run.ttftMs)} | ${fmt(run.totalMs)} | ${fmt(run.retryWaitMs)} | ${run.usage?.total_tokens ?? "-"} | ${run.check?.jsonValid ?? false} | ${run.check?.idsValid ?? false} | ${(run.error ?? run.check?.error ?? "").replace(/\|/g, "\\|")} |`
    )
  }
  lines.push("")
  lines.push("## Embedding candidate (OD-T02)")
  lines.push("")
  lines.push(
    `- Status: ${embedding.status} · Model: \`${embedding.model}\` · Dimensions: ${embedding.dimensions ?? "—"} · Latency ms: ${fmt(embedding.latencyMs)}${embedding.error ? ` · ${embedding.error}` : ""}`
  )
  lines.push("")
  lines.push("## Decision inputs (OD-AI01 / OD-AI02 / OD-AI07 / OD-T02)")
  lines.push("")
  lines.push(
    "- OD-AI01: compare streamed JSON-mode validity and TTFT against the AI_SPEC p95 first-token target (< ~6 s). If JSON mode is unreliable, fall back to a non-streaming structured call and stream validated text."
  )
  lines.push(
    "- OD-AI02: pin the model ID, temperature, and per-call timeouts after checking latency and free-tier token limits."
  )
  lines.push(
    "- OD-T02: if embedding status is `ok`, record dimensions and latency for the `vector(N)` decision (with `DATABASE_SCHEMA.md` OD-D01)."
  )
  lines.push("")

  const mdPath = path.join(outDir, `spike-${timestamp}.md`)
  await writeFile(mdPath, lines.join("\n"), "utf8")

  console.log("")
  console.log(
    `Extraction: JSON ${extractionJsonOk}/${SAMPLE_QUERIES.length}, schema ${extractionSchemaOk}/${SAMPLE_QUERIES.length}`
  )
  console.log(
    `Ranking:    JSON ${rankingJsonOk}/${SAMPLE_QUERIES.length}, ids ${rankingIdsOk}/${SAMPLE_QUERIES.length}`
  )
  console.log(
    `Embedding:  ${embedding.status}${embedding.dimensions ? ` (${embedding.dimensions} dims)` : ""}`
  )
  console.log(`Report: ${mdPath}`)
  console.log(`JSON:   ${jsonPath}`)

  const allGood =
    extractionJsonOk === SAMPLE_QUERIES.length &&
    extractionSchemaOk === SAMPLE_QUERIES.length &&
    rankingJsonOk === SAMPLE_QUERIES.length &&
    rankingIdsOk === SAMPLE_QUERIES.length
  if (!allGood) process.exit(2)
}

main().catch((error) => {
  console.error("Spike failed:", error)
  process.exit(1)
})
