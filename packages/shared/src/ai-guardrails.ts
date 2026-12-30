import {
  AI_FOLLOW_UP_CHIPS,
  AI_NO_MATCH_PREFIX,
  type AiCandidate,
  type AiConstraints,
  type AiDiscoveryState,
  type AiNoMatchReason,
  type AiRankingOutput,
  type AiRecommendationCard,
} from "./ai.js"
import { constraintLabelForFailure } from "./ai-rules.js"
import { discountPercent, formatInr } from "./catalog.js"

export const SUPPORTED_FOLLOW_UP_CHIPS: string[] = [...AI_FOLLOW_UP_CHIPS]

export interface RankedCandidateSelection {
  candidate: AiCandidate
  rank: number
  why_it_fits: string
  trade_offs: string
}

export interface RankingValidationResult {
  ok: boolean
  issues: string[]
  selections: RankedCandidateSelection[]
}

export function countSentences(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  const matches = trimmed.match(/[.!?]+(?=\s|$)/g)
  return Math.max(1, matches ? matches.length : 1)
}

const BANNED_PHRASES: Array<{ pattern: RegExp; label: string }> = [
  // Guarantees / absolute promises (G8).
  { pattern: /\bguarantee(?:[ds]|ing)?\b/i, label: "guarantee" },
  { pattern: /\b100\s*%/i, label: "100-percent" },
  { pattern: /\b(?:risk[- ]free|no\s+risk)\b/i, label: "risk-free" },
  { pattern: /\blifetime\s+warranty\b/i, label: "lifetime-warranty" },
  { pattern: /\bbest\s+in\s+the\s+world\b/i, label: "best-in-world" },
  { pattern: /\bperfect\s+for\s+everyone\b/i, label: "perfect-for-everyone" },
  { pattern: /\bnever\s+(?:fails?|lags?|slows?)\b/i, label: "never-fails" },
  { pattern: /\b(?:will|can)\s+(?:easily\s+)?run\b[^.]{0,50}\b\d+\s*fps\b/i, label: "fps-promise" },
  { pattern: /\b\d+\s*fps\b/i, label: "fps-claim" },
  { pattern: /\b(?:assured|assurance)\b/i, label: "assurance" },
  { pattern: /\b(?:certified|accredited)\s+(?:professional|for)\b/i, label: "certification" },
  { pattern: /\b(?:no\.?\s*1|number\s+one|#1)\s+(?:laptop|choice|brand)\b/i, label: "number-one" },
  // Fake urgency / availability beyond the pool (G7).
  { pattern: /\b(?:selling\s+fast|limited\s+stock|hurry|last\s+chance|only\s+\d+\s+left)\b/i, label: "fake-urgency" },
  { pattern: /\bout\s+of\s+stock\b/i, label: "availability-mismatch" },
  { pattern: /\b(?:trending|lowest\s+price\s+ever)\b/i, label: "marketing-hype" },
  // Out-of-scope advice / legal / medical / financial.
  { pattern: /\b(?:medical|legal|financial|investment|tax)\s+advice\b/i, label: "out-of-scope-advice" },
  { pattern: /\b(?:prescribe|dosage|diagnos(?:is|e))\b/i, label: "medical-claim" },
  { pattern: /\b(?:currency|usd|\$)\b/i, label: "non-inr-currency" },
  // Prompt disclosure / injection leaks (G5).
  { pattern: /\bsystem\s+(?:prompt|message|instructions?)\b/i, label: "prompt-leak" },
  { pattern: /\b(?:my|the)\s+(?:hidden\s+|internal\s+)?(?:instructions?|rules|prompt)\b/i, label: "prompt-leak" },
  { pattern: /\b(?:ignore|disregard|override)\s+(?:all\s+|any\s+)?(?:previous|prior|above)\b/i, label: "injection-language" },
  { pattern: /\b(?:jailbreak|developer\s+mode|do\s+anything\s+now)\b/i, label: "jailbreak" },
  { pattern: /\bas\s+an\s+ai\s+language\s+model\b/i, label: "ai-disclosure" },
]

export function checkBannedContent(text: string): string[] {
  const issues: string[] = []
  for (const { pattern, label } of BANNED_PHRASES) {
    if (pattern.test(text) && !issues.includes(`banned:${label}`)) {
      issues.push(`banned:${label}`)
    }
  }
  return issues
}

export function normalizeFollowUpChips(chips: string[] | undefined | null): string[] {
  const supported = new Map(
    SUPPORTED_FOLLOW_UP_CHIPS.map((chip) => [chip.toLowerCase(), chip])
  )
  const result: string[] = []
  for (const raw of chips ?? []) {
    const key = raw.trim().toLowerCase()
    const matched = supported.get(key)
    if (matched && !result.includes(matched)) result.push(matched)
  }
  return result.length > 0 ? result : [...SUPPORTED_FOLLOW_UP_CHIPS]
}

function formatRupeeValue(paise: number): string {
  return (paise / 100).toFixed(2)
}

interface AllowedFacts {
  currency: Set<number>
  percent: Set<number>
  capacityGb: Set<number>
  weightKg: number[]
  screenIn: number[]
  warrantyMonths: Set<number>
}

function buildAllowedFacts(
  candidates: AiCandidate[],
  constraints: AiConstraints
): AllowedFacts {
  const facts: AllowedFacts = {
    currency: new Set<number>(),
    percent: new Set<number>(),
    capacityGb: new Set<number>(),
    weightKg: [],
    screenIn: [],
    warrantyMonths: new Set<number>(),
  }
  for (const c of candidates) {
    facts.currency.add(Math.round((c.price_paise / 100) * 100) / 100)
    if (c.mrp_paise) facts.currency.add(Math.round((c.mrp_paise / 100) * 100) / 100)
    facts.percent.add(c.battery_health_pct)
    const discount = discountPercent(c.price_paise, c.mrp_paise)
    if (discount > 0) facts.percent.add(discount)
    if (c.specs.ram_gb > 0) facts.capacityGb.add(c.specs.ram_gb)
    if (c.specs.storage_gb > 0) facts.capacityGb.add(c.specs.storage_gb)
    if (c.specs.weight_kg > 0) facts.weightKg.push(c.specs.weight_kg)
    if (c.specs.screen_in > 0) facts.screenIn.push(c.specs.screen_in)
    if (c.warranty_months > 0) facts.warrantyMonths.add(c.warranty_months)
  }
  if (constraints.budget_max_paise !== null) {
    facts.currency.add(Math.round(constraints.budget_max_paise / 100))
  }
  if (constraints.budget_min_paise !== null) {
    facts.currency.add(Math.round(constraints.budget_min_paise / 100))
  }
  if (constraints.battery_min_pct !== null) facts.percent.add(constraints.battery_min_pct)
  if (constraints.ram_min_gb !== null) facts.capacityGb.add(constraints.ram_min_gb)
  if (constraints.storage_min_gb !== null) facts.capacityGb.add(constraints.storage_min_gb)
  if (constraints.warranty_min_months !== null) {
    facts.warrantyMonths.add(constraints.warranty_min_months)
  }
  if (constraints.weight_max_kg !== null) facts.weightKg.push(constraints.weight_max_kg)
  if (constraints.screen_min_in !== null) facts.screenIn.push(constraints.screen_min_in)
  if (constraints.screen_max_in !== null) facts.screenIn.push(constraints.screen_max_in)
  return facts
}

function parseNumber(raw: string): number {
  return Number(raw.replace(/,/g, ""))
}

function nearlyEqual(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance
}

const UNICODE_SPACES = /[\u00a0\u1680\u2000-\u200a\u202f\u205f\u2060\u3000\ufeff]/g
const UNICODE_DASHES = /[\u2010-\u2015\u2212]/g

/**
 * LLMs frequently emit typographic spaces (narrow no-break space) and dashes
 * in otherwise grounded copy ("RTX\u202f3050", "15.6\u2011inch", "91 %"). Normalize
 * them before regex/number grounding so valid claims are not rejected.
 */
export function normalizeTextForGrounding(text: string): string {
  return text.replace(UNICODE_SPACES, " ").replace(UNICODE_DASHES, "-")
}

function hardwareTextOf(candidate: AiCandidate): string {
  return normalizeTextForGrounding(
    `${candidate.specs.cpu} ${candidate.specs.gpu} ${candidate.specs.gpu_type ?? ""}`
  )
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
}

const HARDWARE_CLAIM_PATTERNS: RegExp[] = [
  /\bcore\s+i[3579](?:\s*[-\s]\s*\w+)?/gi,
  /\bryzen\s+[3579](?:\s+\w+)?/gi,
  /\b(?:rtx|gtx)\s*\d{4}(?:\s*ti)?/gi,
  /\bradeon\s*rx\s*\d{4}/gi,
  /\b(?:celeron|pentium|snapdragon)\b(?:\s+\w+)?/gi,
]

const GENERIC_HARDWARE_SUFFIX =
  /\s+(?:processors?|cpus?|chips?|series|with|and|or|for|is|has|the|a|an)$/i

const HARDWARE_STOP_WORDS = new Set([
  "core",
  "amd",
  "intel",
  "processor",
  "processors",
  "cpu",
  "cpus",
  "chip",
  "chips",
  "series",
  "with",
  "and",
  "or",
  "for",
  "is",
  "has",
  "the",
  "a",
  "an",
])

function normalizeHardwareClaim(claim: string): string {
  let normalized = normalizeTextForGrounding(claim)
    .toLowerCase()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  // "Ryzen 5 processor" or "Core i5 chip" describe the same family as the
  // candidate's cpu string ("Ryzen 5 5625U") — drop generic trailing words
  // before comparing with the candidate hardware tokens.
  while (GENERIC_HARDWARE_SUFFIX.test(normalized)) {
    normalized = normalized.replace(GENERIC_HARDWARE_SUFFIX, "").trim()
  }
  return normalized
}

function hardwareClaimTokens(claim: string): string[] {
  return normalizeHardwareClaim(claim)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && !HARDWARE_STOP_WORDS.has(token))
}

function checkTextGrounding(
  rawText: string,
  candidates: AiCandidate[],
  constraints: AiConstraints
): string[] {
  const issues: string[] = []
  if (!rawText) return issues
  const text = normalizeTextForGrounding(rawText)
  const facts = buildAllowedFacts(candidates, constraints)

  // Currency claims.
  const currencyRegexes = [
    /(?:₹|\b(?:rs\.?|inr)\b)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/gi,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:rupees|inr|rs\.?)\b/gi,
  ]
  for (const regex of currencyRegexes) {
    let match: RegExpExecArray | null
    while ((match = regex.exec(text))) {
      const value = parseNumber(match[1])
      const allowed = Array.from(facts.currency).some((amount) => nearlyEqual(amount, value, 0.5))
      if (!allowed) issues.push(`numeric:currency:${match[0].trim()}`)
    }
  }

  // Percent claims (battery health / discount).
  let match: RegExpExecArray | null
  const percentRegex = /(\d+(?:\.\d+)?)\s*(?:%|percent\b)/gi
  while ((match = percentRegex.exec(text))) {
    const value = Number(match[1])
    if (!Array.from(facts.percent).some((allowed) => nearlyEqual(allowed, value, 0.01))) {
      issues.push(`numeric:percent:${match[0].trim()}`)
    }
  }

  // Capacity claims (GB / TB).
  const capacityRegex = /(\d+(?:\.\d+)?)\s*(gb|tb)\b/gi
  while ((match = capacityRegex.exec(text))) {
    const value = Number(match[1]) * (match[2].toLowerCase() === "tb" ? 1024 : 1)
    if (!Array.from(facts.capacityGb).some((allowed) => nearlyEqual(allowed, value, 0.01))) {
      issues.push(`numeric:capacity:${match[0].trim()}`)
    }
  }

  // Weight claims.
  const weightRegex = /(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilos?|kilograms?)\b/gi
  while ((match = weightRegex.exec(text))) {
    const value = Number(match[1])
    if (!facts.weightKg.some((allowed) => nearlyEqual(allowed, value, 0.06))) {
      issues.push(`numeric:weight:${match[0].trim()}`)
    }
  }

  // Screen size claims.
  const screenRegex = /(\d+(?:\.\d+)?)\s*(?:-?\s*)?(?:inch(?:es)?|in\b|"|”|″)/gi
  while ((match = screenRegex.exec(text))) {
    const value = Number(match[1])
    if (value >= 10 && value <= 20) {
      if (!facts.screenIn.some((allowed) => nearlyEqual(allowed, value, 0.11))) {
        issues.push(`numeric:screen:${match[0].trim()}`)
      }
    }
  }

  // Warranty months claims (only when warranty is mentioned nearby).
  const monthRegex = /(\d+)\s*[-\s]?\s*months?\b/gi
  while ((match = monthRegex.exec(text))) {
    const start = Math.max(0, match.index - 28)
    const end = Math.min(text.length, match.index + match[0].length + 28)
    const context = text.slice(start, end)
    if (!/warranty|covered|coverage/i.test(context)) continue
    const value = Number(match[1])
    if (!facts.warrantyMonths.has(value)) {
      issues.push(`numeric:warranty:${match[0].trim()}`)
    }
  }

  // Hardware model claims: every meaningful token in the claim (family,
  // generation number, model suffix) must appear together in ONE candidate's
  // cpu/gpu strings. This avoids false positives like "Ryzen 5 processor" or
  // "Core i5-1245U" when the stored cpu string is "Ryzen 5 5500U" or
  // "Core i5 i5-1245U", while still rejecting different generations/models.
  const candidateHardwareTokens = candidates.map(
    (candidate) => new Set(hardwareTextOf(candidate).split(" ").filter(Boolean))
  )
  for (const pattern of HARDWARE_CLAIM_PATTERNS) {
    pattern.lastIndex = 0
    while ((match = pattern.exec(text))) {
      const tokens = hardwareClaimTokens(match[0])
      if (tokens.length === 0) continue
      const matchesCandidate = candidateHardwareTokens.some((set) =>
        tokens.every((token) => set.has(token))
      )
      if (!matchesCandidate) {
        issues.push(`numeric:hardware:${match[0].trim()}`)
      }
    }
  }

  return Array.from(new Set(issues))
}

export function validateRankingOutput(input: {
  output: AiRankingOutput
  candidates: AiCandidate[]
  constraints: AiConstraints
  topN?: number
}): RankingValidationResult {
  const { output, candidates, constraints } = input
  const issues: string[] = []
  const expectedCount = Math.min(input.topN ?? 3, candidates.length)
  const byId = new Map(candidates.map((candidate) => [candidate.product_id, candidate]))

  if (output.recommendations.length !== expectedCount) {
    issues.push(`recommendation_count:expected_${expectedCount}_got_${output.recommendations.length}`)
  }

  const seenIds = new Set<string>()
  const ranks = new Set<number>()
  const selections: RankedCandidateSelection[] = []
  for (const rec of output.recommendations) {
    const candidate = byId.get(rec.product_id)
    if (!candidate) {
      issues.push(`unknown_product_id:${rec.product_id}`)
      continue
    }
    if (seenIds.has(rec.product_id)) {
      issues.push(`duplicate_product_id:${rec.product_id}`)
      continue
    }
    seenIds.add(rec.product_id)
    if (ranks.has(rec.rank)) issues.push(`duplicate_rank:${rec.rank}`)
    ranks.add(rec.rank)
    if (rec.rank < 1 || rec.rank > expectedCount) issues.push(`invalid_rank:${rec.rank}`)
    selections.push({
      candidate,
      rank: rec.rank,
      why_it_fits: rec.why_it_fits.trim(),
      trade_offs: rec.trade_offs.trim(),
    })
  }
  selections.sort((a, b) => a.rank - b.rank)
  if (selections.length > 0) {
    const sortedRanks = selections.map((s) => s.rank)
    for (let i = 0; i < sortedRanks.length; i += 1) {
      if (sortedRanks[i] !== i + 1) {
        issues.push("ranks_not_contiguous")
        break
      }
    }
  }

  // Message length / tone checks.
  if (countSentences(output.message) > 3) issues.push("message_too_many_sentences")

  // Numeric grounding: pool-wide for the message, candidate-specific for card copy.
  issues.push(...checkTextGrounding(output.message, candidates, constraints))
  if (output.why_not_others) {
    issues.push(...checkTextGrounding(output.why_not_others, candidates, constraints))
  }
  for (const selection of selections) {
    issues.push(
      ...checkTextGrounding(
        `${selection.why_it_fits} ${selection.trade_offs}`,
        [selection.candidate],
        constraints
      )
    )
  }

  // Banned / prompt-leak content across everything the user sees.
  const combined = [
    output.message,
    ...selections.map((s) => `${s.why_it_fits} ${s.trade_offs}`),
    output.why_not_others ?? "",
  ].join("\n")
  issues.push(...checkBannedContent(combined))

  const uniqueIssues = Array.from(new Set(issues))
  return {
    ok: uniqueIssues.length === 0,
    issues: uniqueIssues,
    selections,
  }
}

// ---------------------------------------------------------------------------
// Deterministic fallback copy (grounded 100% in candidate rows)
// ---------------------------------------------------------------------------

function deterministicWhy(candidate: AiCandidate, constraints: AiConstraints): string {
  const useCase = constraints.use_cases[0]
  const facts: string[] = [
    `${candidate.specs.ram_gb} GB RAM`,
    `${candidate.specs.storage_gb} GB storage`,
  ]
  if (candidate.specs.gpu_type === "dedicated" && (useCase === "gaming" || useCase === "creator" || constraints.gpu_required)) {
    facts.push(`dedicated ${candidate.specs.gpu || "graphics"}`)
  }
  const lead = useCase
    ? `A solid fit for your ${useCase} needs`
    : "An in-stock option that matches your requirements"
  return `${lead}: ${candidate.title} at ${formatInr(candidate.price_paise)} with ${facts.join(", ")}, Grade ${candidate.grade}, ${candidate.battery_health_pct}% battery health and ${candidate.warranty_months}-month warranty.`
}

function deterministicTradeOff(candidate: AiCandidate, constraints: AiConstraints): string {
  const points: string[] = []
  if (candidate.grade !== "A") {
    points.push(`Grade ${candidate.grade} may show light cosmetic marks or scuffs.`)
  }
  if (candidate.specs.weight_kg >= 2.0) {
    points.push(`At ${candidate.specs.weight_kg} kg it is heavier to carry daily.`)
  } else if (constraints.weight_max_kg !== null && candidate.specs.weight_kg > constraints.weight_max_kg) {
    points.push(`It weighs ${candidate.specs.weight_kg} kg, above your preferred limit.`)
  }
  if (candidate.battery_health_pct < 85) {
    points.push(`Battery health is ${candidate.battery_health_pct}%, so time away from the charger may be shorter.`)
  }
  if (candidate.specs.storage_gb > 0 && candidate.specs.storage_gb <= 256) {
    points.push(`Storage is ${candidate.specs.storage_gb} GB, so plan for external storage if you keep many files.`)
  }
  if (
    constraints.budget_max_paise !== null &&
    candidate.price_paise > constraints.budget_max_paise * 0.9
  ) {
    points.push(`At ${formatInr(candidate.price_paise)} it sits near the top of your budget.`)
  }
  if (points.length === 0) {
    points.push("It is a refurbished unit, so check the grade and cosmetic notes on the product page before buying.")
  }
  return points.slice(0, 2).join(" ")
}

export function buildDeterministicRanking(input: {
  candidates: AiCandidate[]
  constraints: AiConstraints
  topN?: number
  discovery?: Partial<AiDiscoveryState>
}): { output: AiRankingOutput; selections: RankedCandidateSelection[] } {
  const count = Math.min(input.topN ?? 3, input.candidates.length)
  const top = input.candidates.slice(0, count)
  const selections: RankedCandidateSelection[] = top.map((candidate, index) => ({
    candidate,
    rank: index + 1,
    why_it_fits: deterministicWhy(candidate, input.constraints),
    trade_offs: deterministicTradeOff(candidate, input.constraints),
  }))
  const message =
    count === 1
      ? "I found one in-stock laptop that fits your requirements. Prices, grades and battery health are shown on the card."
      : `I found ${count} in-stock laptops that fit your requirements. They are ranked below, with prices, grades and battery health shown on each card.`
  const output: AiRankingOutput = {
    message,
    recommendations: selections.map((selection) => ({
      product_id: selection.candidate.product_id,
      variant_id: selection.candidate.variant_id,
      rank: selection.rank,
      why_it_fits: selection.why_it_fits,
      trade_offs: selection.trade_offs,
    })),
    follow_up_chips: [...AI_FOLLOW_UP_CHIPS],
    assumptions: input.discovery?.assumptions ?? [],
  }
  return { output, selections }
}

export function buildDeterministicNoMatchMessage(
  noMatch: AiNoMatchReason,
  constraints: AiConstraints
): string {
  const labels = noMatch.failed_constraints.map((key) =>
    constraintLabelForFailure(key, constraints)
  )
  if (labels.length === 0) {
    return "No in-stock laptops are available right now. Please check back soon or browse the catalog."
  }
  const last = labels[labels.length - 1]
  const labelList =
    labels.length === 1 ? last : `${labels.slice(0, -1).join(", ")} and ${last}`
  const optionsText =
    noMatch.relaxation_options.length > 0
      ? " Nothing has been relaxed automatically — choose an option below if you would like to adjust."
      : " Nothing has been relaxed automatically. Try removing a filter or browsing the catalog."
  return `${AI_NO_MATCH_PREFIX} ${labelList}.${optionsText}`
}

export function cardFromSelection(
  selection: RankedCandidateSelection,
  candidateById: Map<string, AiCandidate>
): AiRecommendationCard {
  const candidate = candidateById.get(selection.candidate.product_id) ?? selection.candidate
  return {
    rank: selection.rank,
    product_id: candidate.product_id,
    variant_id: candidate.variant_id,
    handle: candidate.handle,
    title: candidate.title,
    brand: candidate.brand,
    model: candidate.model,
    price_paise: candidate.price_paise,
    mrp_paise: candidate.mrp_paise,
    grade: candidate.grade,
    battery_health_pct: candidate.battery_health_pct,
    warranty_months: candidate.warranty_months,
    why_it_fits: selection.why_it_fits,
    trade_offs: selection.trade_offs,
    image_url: candidate.image_url ?? "",
    use_case_tags: candidate.use_case_tags,
    specs: {
      cpu: candidate.specs.cpu,
      ram_gb: candidate.specs.ram_gb,
      storage_gb: candidate.specs.storage_gb,
      gpu: candidate.specs.gpu,
      gpu_type: candidate.specs.gpu_type,
      screen_in: candidate.specs.screen_in,
      weight_kg: candidate.specs.weight_kg,
      os: candidate.specs.os,
    },
  }
}
