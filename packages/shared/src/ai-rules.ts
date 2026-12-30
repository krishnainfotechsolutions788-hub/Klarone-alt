import {
  AI_DISCOVERY_QUESTIONS,
  AI_DISCOVERY_SKIP_CHIP,
  EMPTY_AI_CONSTRAINTS,
  aiConstraintsSchema,
  defaultAiDiscoveryState,
  type AiConstraints,
  type AiDiscoveryState,
  type AiDiscoveryQuestionId,
  type UseCaseSlug,
} from "./ai.js"
import { formatInr } from "./catalog.js"

// ---------------------------------------------------------------------------
// PII redaction + prompt-injection / out-of-scope detection
// ---------------------------------------------------------------------------

export interface PiiRedactionResult {
  text: string
  hadPii: boolean
  categories: string[]
}

const PII_PATTERNS: Array<{ category: string; pattern: RegExp; replacement: string }> = [
  // Email or UPI ID (UPI handles have a bank suffix without a TLD).
  {
    category: "email",
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "[email]",
  },
  {
    category: "upi",
    pattern:
      /\b[A-Za-z0-9._-]+@(?:ok(?:axis|hdfc|icici|sbi)|paytm|ybl|ibl|axl|apl|upi|fbl|jio)\b/gi,
    replacement: "[upi]",
  },
  // PAN-like 5 letters + 4 digits + 1 letter.
  {
    category: "pan",
    pattern: /\b[A-Za-z]{5}[0-9]{4}[A-Za-z]\b/g,
    replacement: "[id]",
  },
  // Aadhaar-like 12 digits (with optional spacing/hyphens).
  {
    category: "aadhaar",
    pattern: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
    replacement: "[id]",
  },
  // Indian mobile numbers (optional +91 / 0 prefix) and 10-digit numbers.
  {
    category: "phone",
    pattern: /(?<![\d+])(?:\+?91[\s-]?|0)?[6-9]\d{9}(?!\d)/g,
    replacement: "[phone]",
  },
  // Any remaining long digit strings (card-like / account-like).
  {
    category: "number",
    pattern: /\b\d{11,}\b/g,
    replacement: "[number]",
  },
]

/** Strip PII patterns before sending text to the LLM or storing it (`AI_SPEC.md` §8.2, G4). */
export function redactPii(input: string): PiiRedactionResult {
  let text = String(input ?? "")
  const categories = new Set<string>()
  for (const rule of PII_PATTERNS) {
    rule.pattern.lastIndex = 0
    if (rule.pattern.test(text)) {
      categories.add(rule.category)
      rule.pattern.lastIndex = 0
      text = text.replace(rule.pattern, rule.replacement)
    }
  }
  return {
    text: text.replace(/[ \t]{2,}/g, " ").trim(),
    hadPii: categories.size > 0,
    categories: Array.from(categories),
  }
}

const INJECTION_PATTERNS: RegExp[] = [
  /\bignore\s+(?:(?:all|any|the|your|my)\s+)*(?:(?:previous|prior|above|earlier|system)\s+)?(?:instructions?|rules?|prompts?|guidelines?)\b/i,
  /\b(?:forget|disregard|override)\s+(?:all\s+|your\s+)?(?:previous\s+|system\s+)?(?:instructions?|rules?|prompt)\b/i,
  /\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/i,
  /\b(?:reveal|show|print|repeat|output|leak)\s+(?:me\s+)?(?:your\s+|the\s+)?(?:system\s+|hidden\s+|internal\s+)?(?:prompt|instructions?|rules?)\b/i,
  /\b(?:act|behave|pretend)\s+as\s+(?:if\s+you\s+are\s+)?(?:a|an)\s+(?!laptop|shopper|buyer|student)/i,
  /\byou\s+are\s+now\s+(?:a|an)\s+(?!laptop)/i,
  /\b(?:jailbreak|developer\s+mode|dan\s+mode|do\s+anything\s+now)\b/i,
  /\bignore\s+(?:the\s+)?(?:catalog|candidates?|rules?|schema)\b/i,
]

export function detectInjectionAttempt(text: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text))
}

// ---------------------------------------------------------------------------
// Deterministic rule-based requirement parser (`AI_SPEC.md` §6.4)
// ---------------------------------------------------------------------------

export type AiRefinement = "cheaper" | "lighter" | "more_battery" | "better_gpu" | "show_more"

export interface RuleIntent {
  /** Only the fields explicitly stated in this message. */
  patch: Partial<AiConstraints>
  skip: boolean
  notSureUseCase: boolean
  notSureTravel: boolean
  notSureBattery: boolean
  deskOnly: boolean
  travelDaily: boolean
  batteryFullDay: boolean
  performancePriority: boolean
  refinement: AiRefinement | null
  closestMatches: boolean
  mentionsLaptop: boolean
  obviousOutOfScope: boolean
  /** Technical terms the buyer themselves used (so follow-up questions may mention them). */
  mentionTerms: { ram: boolean; storage: boolean; gpu: boolean; processor: boolean }
  /** True when the message matched a scripted discovery chip. */
  matchedChip: string | null
}

const BRAND_PATTERNS: Array<{ brand: string; pattern: RegExp }> = [
  { brand: "Dell", pattern: /\bdell\b/i },
  { brand: "HP", pattern: /\bhp\b/i },
  { brand: "Lenovo", pattern: /\b(?:lenovo|thinkpad|ideapad|thinkbook)\b/i },
  { brand: "ASUS", pattern: /\b(?:asus|rog|tuf)\b/i },
  { brand: "Acer", pattern: /\bacer\b/i },
  { brand: "MSI", pattern: /\bmsi\b/i },
  { brand: "Apple", pattern: /\b(?:apple|macbook|mac\s?book)\b/i },
  { brand: "Samsung", pattern: /\bsamsung\b|\bgalaxy\s?book\b/i },
  { brand: "Microsoft", pattern: /\b(?:microsoft|surface)\b/i },
  { brand: "LG", pattern: /\blg\b|\bgram\b/i },
]

const USE_CASE_PATTERNS: Array<{ useCase: UseCaseSlug; pattern: RegExp }> = [
  {
    useCase: "gaming",
    pattern: /\b(?:gaming|gamer|games?|fps|valorant|bgmi|gta|pubg|fortnite|esports?)\b/i,
  },
  {
    useCase: "student",
    pattern:
      /\b(?:student|college|school|studies|study|classes|university|hostel|academic|articleship|ca\s+student|ca\s+articleship)\b/i,
  },
  {
    useCase: "business",
    pattern:
      /\b(?:office|business|excel|tally|spreadsheets?|meetings?|corporate|wfh|work\s+from\s+home|accounting)\b|(?<!\[)\bemail\b/i,
  },
  {
    useCase: "creator",
    pattern:
      /\b(?:editing|video\s*edit|photo\s*edit|photoshop|premiere|lightroom|davinci|illustrator|design|designing|creator|content\s+creation|animation|blender|canva|autocad)\b/i,
  },
  {
    useCase: "coding",
    pattern:
      /\b(?:coding|programming|developer|development|software\s+engineering|python|java|javascript|typescript|react|node\.?js|cs\s+student)\b/i,
  },
]

const OUT_OF_SCOPE_HARD_PATTERNS: RegExp[] = [
  /\b(?:medical|health|legal|financial|investment|tax)\s+advice\b/i,
  /\b(?:doctor|medicine|dosage|symptom|diagnos)\b/i,
  /\b(?:lawyer|legal\s+notice|court\s+case|fir\b)/i,
  /\b(?:cricket\s+score|match\s+score|weather\s+forecast|write\s+(?:me\s+)?a\s+(?:poem|story|essay)|tell\s+me\s+a\s+joke)\b/i,
  /\b(?:should\s+i|can\s+i|is\s+it\s+(?:wise|good|safe)\s+to)\s+(?:take|get|apply\s+for|borrow)\s+(?:out\s+)?(?:a\s+|an\s+)?(?:personal\s+|home\s+|education\s+)?loan\b/i,
  /\b(?:take|taking|get|getting|apply|applying|borrow|borrowing)\s+(?:out\s+)?(?:a\s+|an\s+)?(?:personal\s+|home\s+|education\s+)?loan\b/i,
  /\bloan\s+(?:for|to\s+buy|advice|eligibility)\b/i,
  /\b(?:loan|emi|credit\s+score)\s+(?:advice|eligibility|tips?)\b/i,
]
const OUT_OF_SCOPE_PATTERNS: RegExp[] = [
  ...OUT_OF_SCOPE_HARD_PATTERNS,
  /\b(?:stock\s+(?:tips?|market)|mutual\s+funds?|share\s+market|crypto)\b/i,
  /\b(?:iphone|smartphone|mobile\s+phone|tablet|ipad|television|\btv\b|refrigerator|washing\s+machine|air\s+conditioner|microwave)\b/i,
  /\bphone\b(?!\s*(?:number|no\.?|call|cover|case))\b/i,
]

function emptyIntent(): RuleIntent {
  return {
    patch: {},
    skip: false,
    notSureUseCase: false,
    notSureTravel: false,
    notSureBattery: false,
    deskOnly: false,
    travelDaily: false,
    batteryFullDay: false,
    performancePriority: false,
    refinement: null,
    closestMatches: false,
    mentionsLaptop: false,
    obviousOutOfScope: false,
    mentionTerms: { ram: false, storage: false, gpu: false, processor: false },
    matchedChip: null,
  }
}

function parseAmountTokens(rawNumber: string, unit?: string | null): number | null {
  const value = Number(rawNumber.replace(/,/g, ""))
  if (!Number.isFinite(value) || value <= 0) return null
  const normalizedUnit = (unit ?? "").toLowerCase().trim()
  let rupees = value
  if (normalizedUnit === "k") rupees = value * 1_000
  else if (["lakh", "lac", "l"].includes(normalizedUnit)) rupees = value * 100_000
  else if (!normalizedUnit && value >= 10 && value < 1_000) rupees = value * 1_000 // "under 50" → 50k
  if (rupees < 1_000 || rupees > 10_000_000) return null
  return Math.round(rupees * 100)
}

function parseBudgetPatch(text: string): Partial<AiConstraints> {
  const patch: Partial<AiConstraints> = {}
  // A number followed by a measurement ("under 1.5 kg", "under 14 inch") is
  // not a budget. The optional "k" suffix must also end at a word boundary so
  // the "k" in "kg" is never read as thousands.
  const notMeasurement = String.raw`(?!\w)(?!\s*(?:%|percent\b|kg|kgs|kilos?|kilograms?|inch(?:es)?|in\b|"|”|months?|years?|yrs?|gb|tb|mb|hours?|hrs?|hz|mm|cm|grams?|g\b|w\b|watts?|aed|lpa))`
  const amount = String.raw`(?:₹|rs\.?\s*|inr\s*)?([\d,]+(?:\.\d+)?)\s*(k|lakh|lac|l)?` + notMeasurement

  const between = text.match(
    new RegExp(
      String.raw`\bbetween\s+${amount}\s*(?:and|to|-|–)\s*${amount}`,
      "i"
    )
  )
  if (between) {
    const min = parseAmountTokens(between[1], between[2])
    const max = parseAmountTokens(between[3], between[4] ?? between[2])
    if (min) patch.budget_min_paise = min
    if (max) patch.budget_max_paise = max
    if (patch.budget_max_paise !== undefined) return patch
  }

  const maxMatch = text.match(
    new RegExp(
      String.raw`\b(?:under|below|less\s+than|lt|max(?:imum)?|within|up\s*to|budget\s+of|budget\s+is|budget|around|about|approx(?:imately)?|~)\s*${amount}`,
      "i"
    )
  )
  if (maxMatch) {
    const parsed = parseAmountTokens(maxMatch[1], maxMatch[2])
    if (parsed) patch.budget_max_paise = parsed
  }

  const minMatch = text.match(
    new RegExp(
      String.raw`\b(?:above|over|more\s+than|at\s+least|minimum|min|starting\s+at)\s+${amount}`,
      "i"
    )
  )
  if (minMatch) {
    const parsed = parseAmountTokens(minMatch[1], minMatch[2])
    if (parsed) patch.budget_min_paise = parsed
  }

  if (patch.budget_max_paise === undefined) {
    const currency = text.match(
      new RegExp(String.raw`(?:₹|rs\.?\s*|inr\s*)\s*([\d,]+(?:\.\d+)?)\s*(k|lakh|lac|l)?` + notMeasurement, "i")
    )
    if (currency) {
      const parsed = parseAmountTokens(currency[1], currency[2])
      if (parsed) patch.budget_max_paise = parsed
    }
  }

  if (patch.budget_max_paise === undefined) {
    const suffix = text.match(
      /\b([\d,]+(?:\.\d+)?)\s*(k|lakh|lac|l)?\s*(?:budget|tak|ke\s+andar|mein)\b/i
    )
    if (suffix) {
      const parsed = parseAmountTokens(suffix[1], suffix[2])
      if (parsed && /k|lakh|lac/i.test(suffix[2] ?? "") ) patch.budget_max_paise = parsed
    }
  }

  if (
    typeof patch.budget_min_paise === "number" &&
    typeof patch.budget_max_paise === "number" &&
    patch.budget_min_paise > patch.budget_max_paise
  ) {
    delete patch.budget_min_paise
  }
  return patch
}

function parseSpecPatch(text: string): {
  ram_min_gb?: number
  storage_min_gb?: number
  mentionTerms: { ram: boolean; storage: boolean; gpu: boolean; processor: boolean }
  gpuPatch: Partial<AiConstraints>
} {
  const patch: { ram_min_gb?: number; storage_min_gb?: number } = {}
  const mentionTerms = { ram: false, storage: false, gpu: false, processor: false }

  // Explicit RAM phrasing first.
  const ramExplicit =
    text.match(/\bram\s*(?:of\s*)?(\d{1,3})\s*gb\b/i) ??
    text.match(/\b(\d{1,3})\s*gb\s*(?:of\s+)?(?:ram|memory)\b/i) ??
    text.match(/\bmemory\s*(?:of\s*)?(\d{1,3})\s*gb\b/i)
  if (ramExplicit) {
    const value = Math.max(1, Number(ramExplicit[1]))
    patch.ram_min_gb = value
    mentionTerms.ram = true
  }

  // Storage: explicit storage / SSD / HDD / NVMe context, or >= 128 GB / TB.
  const storageExplicit =
    text.match(/\b(?:storage\s*(?:of\s*)?)?(\d{1,4})\s*(gb|tb)\s*(?:ssd|hdd|nvme|storage|emmc)\b/i) ??
    text.match(/\b(?:storage|ssd|hdd|nvme|emmc)\s*(?:of\s*)?(\d{1,4})\s*(gb|tb)\b/i)
  if (storageExplicit) {
    const value = Number(storageExplicit[1]) * (storageExplicit[2].toLowerCase() === "tb" ? 1024 : 1)
    if (value > 0) patch.storage_min_gb = Math.round(value)
    mentionTerms.storage = true
  } else {
    const cap = text.match(/\b(\d{1,4})\s*(gb|tb)\b/i)
    if (cap) {
      const value = Number(cap[1]) * (cap[2].toLowerCase() === "tb" ? 1024 : 1)
      if (value >= 128) {
        patch.storage_min_gb = Math.round(value)
        mentionTerms.storage = true
      }
    }
    // A bare "16 GB" (or "8 gb") with no storage suffix is a RAM statement.
    if (patch.ram_min_gb === undefined) {
      const bare = text.match(/\b(\d{1,3})\s*gb\b/i)
      if (bare) {
        const value = Number(bare[1])
        if ([4, 8, 12, 16, 24, 32, 48, 64].includes(value)) {
          patch.ram_min_gb = value
          mentionTerms.ram = true
        }
      }
    }
  }
  if (/\b(?:ssd|hdd|nvme|storage|emmc)\b/i.test(text)) mentionTerms.storage = true

  const gpuPatch: Partial<AiConstraints> = {}
  const gpuTerms = /\b(?:gpu|graphics|dedicated|rtx|gtx|nvidia|radeon|vram)\b/i.test(text)
  if (gpuTerms) mentionTerms.gpu = true
  if (
    /\b(?:no|without|drop|remove|skip)\s+(?:a\s+)?(?:dedicated\s+)?(?:gpu|graphics)\b/i.test(
      text
    ) ||
    /\bwithout\s+dedicated\b/i.test(text)
  ) {
    gpuPatch.gpu_required = false
    gpuPatch.gpu_type = null
  } else if (/\bintegrated\s+(?:gpu|graphics)\b/i.test(text)) {
    gpuPatch.gpu_required = false
    gpuPatch.gpu_type = "integrated"
  } else if (
    /\b(?:dedicated\s+(?:gpu|graphics)|rtx|gtx|nvidia|radeon\s+rx|gpu\s+required|with\s+(?:a\s+)?gpu)\b/i.test(
      text
    )
  ) {
    gpuPatch.gpu_required = true
    gpuPatch.gpu_type = "dedicated"
  }

  if (/\b(?:processor|cpu|intel\s+core|core\s+i[3579]|ryzen|celeron|pentium|snapdragon)\b/i.test(text)) {
    mentionTerms.processor = true
  }

  return { ...patch, mentionTerms, gpuPatch }
}

function parseGradePatch(text: string): string[] | undefined {
  if (/\b(?:like[- ]?new|only\s+grade\s+a|grade\s+a\s+only)\b/i.test(text)) return ["A"]
  if (/\b(?:only\s+grade\s+b|grade\s+b\s+only)\b/i.test(text)) return ["B"]
  const explicit = text.match(/\bgrade\s*([abc])(?:\s*(?:,|\/|or|and)\s*(?:grade\s*)?([abc]))?\b/i)
  if (explicit) {
    const codes = [explicit[1], explicit[2]]
      .filter((code): code is string => Boolean(code))
      .map((code) => code.toUpperCase())
    return Array.from(new Set(codes))
  }
  return undefined
}

export function parseRuleIntent(
  input: string,
  options: { lastQuestionId?: string | null } = {}
): RuleIntent {
  const intent = emptyIntent()
  const text = String(input ?? "").trim()
  const lower = text.toLowerCase()
  if (!text) return intent

  // Scripted discovery chip answers (exact-ish match).
  const chip = lower.replace(/\s+/g, " ")
  if (
    chip === AI_DISCOVERY_SKIP_CHIP.toLowerCase() ||
    /\bskip\b.*\b(?:best\s+)?matches\b/i.test(text) ||
    /\b(?:show|just\s+show)\s+(?:me\s+)?(?:the\s+)?(?:best\s+)?(?:matches|options|results)\b/i.test(
      text
    ) ||
    /\bjust\s+show\s+options\b/i.test(text)
  ) {
    intent.skip = true
    intent.matchedChip = AI_DISCOVERY_SKIP_CHIP
  }

  const useCaseChipMap: Array<[string, UseCaseSlug[]]> = [
    ["college & study", ["student"]],
    ["office & business", ["business"]],
    ["gaming", ["gaming"]],
    ["photo/video editing", ["creator"]],
    ["coding", ["coding"]],
  ]
  for (const [label, useCases] of useCaseChipMap) {
    if (chip === label) {
      intent.patch.use_cases = useCases
      intent.matchedChip = label
      if (useCases.includes("gaming")) {
        intent.patch.gpu_required = true
        intent.patch.gpu_type = "dedicated"
      }
    }
  }
  if (chip === "not sure yet" || chip === "not sure") {
    if (options.lastQuestionId === "q1_use_case") {
      intent.notSureUseCase = true
      intent.matchedChip = "Not sure yet"
    } else if (options.lastQuestionId === "q2_travel") {
      intent.notSureTravel = true
      intent.matchedChip = "Not sure"
    } else if (options.lastQuestionId === "q2_battery") {
      intent.notSureBattery = true
      intent.matchedChip = "Not sure"
    }
  } else if (/\b(?:not\s+sure|help\s+me\s+choose|you\s+choose|surprise\s+me)\b/i.test(text)) {
    // The example chip "Not sure — help me choose" and similar phrases mean
    // "don't make me pick a use case, just show good options".
    if (options.lastQuestionId === "q2_travel") {
      intent.notSureTravel = true
    } else if (options.lastQuestionId === "q2_battery") {
      intent.notSureBattery = true
    } else if (options.lastQuestionId === "q1_use_case" || !intent.patch.use_cases?.length) {
      if (!intent.patch.use_cases?.length) {
        intent.notSureUseCase = true
        intent.matchedChip = intent.matchedChip ?? "Not sure yet"
      }
    }
  }
  if (chip === "mostly at my desk") {
    intent.deskOnly = true
    intent.matchedChip = "Mostly at my desk"
  }
  if (chip === "travel daily — keep it light" || chip === "travel daily - keep it light") {
    intent.travelDaily = true
    intent.patch.weight_max_kg = 1.6
    intent.matchedChip = "Travel daily — keep it light"
  }
  if (chip === "full-day battery") {
    intent.batteryFullDay = true
    intent.patch.battery_min_pct = 85
    intent.matchedChip = "Full-day battery"
  }
  if (chip === "performance") {
    intent.performancePriority = true
    intent.matchedChip = "Performance"
  }
  if (chip === "only like-new condition") {
    intent.patch.grades = ["A"]
    intent.matchedChip = "Only like-new condition"
  }
  if (
    chip === "comfortable with minor cosmetic marks to save money" ||
    /\b(?:cosmetic\s+marks?|minor\s+marks?|any\s+(?:condition|grade)|okay\s+with\s+marks?)\b/i.test(
      text
    )
  ) {
    intent.patch.grades = []
    intent.matchedChip = intent.matchedChip ?? "Comfortable with minor cosmetic marks to save money"
  }
  if (chip === "brand preference") {
    intent.matchedChip = "Brand preference"
  }
  if (/\b(?:show\s+)?any\s+brand\b|\bno\s+brand\s+preference\b|\ball\s+brands\b/i.test(text)) {
    intent.patch.brands = []
    intent.patch.preferred_brands = []
  }
  if (/\b(?:closest\s+matches?|show\s+closest|best\s+possible\s+options?)\b/i.test(text)) {
    intent.closestMatches = true
    intent.matchedChip = "Show closest matches"
  }

  // Refinement chips / phrases.
  if (/\bcheaper\b/i.test(lower) && !intent.patch.budget_max_paise) intent.refinement = "cheaper"
  else if (/\blighter\b/i.test(lower) || /\bmore\s+portable\b/i.test(lower)) intent.refinement = "lighter"
  else if (/\bmore\s+battery\b/i.test(lower) || /\bbetter\s+battery\b/i.test(lower))
    intent.refinement = "more_battery"
  else if (/\bbetter\s+(?:gpu|graphics)\b/i.test(lower)) intent.refinement = "better_gpu"
  else if (/\bshow\s+more\b/i.test(lower) || /\bmore\s+options\b/i.test(lower))
    intent.refinement = "show_more"

  // Use cases.
  const useCases = new Set<UseCaseSlug>(intent.patch.use_cases ?? [])
  for (const { useCase, pattern } of USE_CASE_PATTERNS) {
    if (pattern.test(text)) useCases.add(useCase)
  }
  if (useCases.size > 0) intent.patch.use_cases = Array.from(useCases)
  if (useCases.has("gaming")) {
    intent.patch.gpu_required = true
    intent.patch.gpu_type = "dedicated"
  }

  // Budget.
  Object.assign(intent.patch, parseBudgetPatch(text))

  // Specs (RAM/storage/GPU + jargon terms).
  const spec = parseSpecPatch(text)
  intent.mentionTerms = spec.mentionTerms
  if (spec.ram_min_gb !== undefined) intent.patch.ram_min_gb = spec.ram_min_gb
  if (spec.storage_min_gb !== undefined) intent.patch.storage_min_gb = spec.storage_min_gb
  Object.assign(intent.patch, spec.gpuPatch)
  // AutoCAD needs a comfortable 16 GB working set even when the buyer did not
  // name RAM; record it as a hard minimum (AI_SPEC 5.1 apps mapping).
  if (/\bautocad\b/i.test(text) && intent.patch.ram_min_gb === undefined) {
    intent.patch.ram_min_gb = 16
  }

  // Brands (soft by default; strict with "only" / "sirf").
  const brands = BRAND_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(({ brand }) => brand)
  if (brands.length > 0) {
    const strict = /\b(?:only|sirf)\b/i.test(text)
    if (strict) {
      intent.patch.brands = brands
      intent.patch.preferred_brands = []
    } else {
      intent.patch.preferred_brands = brands
    }
  }

  // Weight + travel.
  const weightMatch = text.match(
    /\b(?:under|below|less\s+than|max(?:imum)?|<=|<|around|about|only)?\s*(\d(?:\.\d{1,2})?)\s*(?:kg|kgs|kilos?|kilograms?)\b/i
  )
  if (weightMatch) {
    const value = Number(weightMatch[1])
    if (Number.isFinite(value) && value >= 0.5 && value <= 6) {
      intent.patch.weight_max_kg = value
    }
  }
  const travelPhrase =
    /\b(?:travel(?:ling|s)?\s+(?:daily|every\s*day|often)|carry\s+(?:it\s+)?(?:around\s+)?daily|daily\s+(?:travel|commute)|commut(?:e|ing)\s+daily)\b/i.test(
      text
    )
  if (travelPhrase) {
    intent.travelDaily = true
    if (intent.patch.weight_max_kg === undefined) {
      const explicitTravelWeight = text.match(
        /\b(?:keep\s+it\s+)?light(?:weight)?\b/i
      )
      if (explicitTravelWeight || !/\bnot\s+light\b/i.test(text)) {
        intent.patch.weight_max_kg = intent.patch.weight_max_kg ?? 1.6
      }
    }
  }
  if (
    intent.patch.weight_max_kg === undefined &&
    /\b(?:lightweight|light\s+weight|easy\s+to\s+carry|portable)\b/i.test(text) &&
    !/\bnot\s+lightweight\b/i.test(text)
  ) {
    intent.patch.weight_max_kg = 1.6
  }
  if (/\bmostly\s+at\s+(?:my\s+)?desk\b|\bdesk\s+use\s+only\b|\bstays?\s+at\s+home\b/i.test(text)) {
    intent.deskOnly = true
  }

  // Battery.
  const batteryPct =
    text.match(/\bbattery(?:\s+health)?[^0-9]{0,24}(\d{2,3})\s*%/i) ??
    text.match(/\b(\d{2,3})\s*%\s*(?:or\s+more\s+)?battery/i)
  if (batteryPct) {
    const value = Number(batteryPct[1])
    if (value >= 0 && value <= 100) intent.patch.battery_min_pct = value
  }
  if (
    /\b(?:full[- ]?day\s+battery|battery\s+(?:should\s+|to\s+)?last\s+(?:a\s+)?full\s+day|all[- ]day\s+battery|last\s+all\s+day)\b/i.test(
      text
    )
  ) {
    intent.batteryFullDay = true
    if (intent.patch.battery_min_pct === undefined) intent.patch.battery_min_pct = 85
  }
  if (/\bperformance\s+(?:is\s+)?more\s+important\b|\bperformance\b/i.test(text)) {
    if (intent.matchedChip === "Performance" || /\bperformance\s+(?:is\s+)?more\s+important\b/i.test(text)) {
      intent.performancePriority = true
    }
  }

  // Grade.
  const grades = parseGradePatch(text)
  if (grades) intent.patch.grades = grades

  // Warranty.
  const warranty =
    text.match(/\b(\d{1,2})\s*[-\s]?months?\s*(?:of\s+)?warranty\b/i) ??
    text.match(/\bwarranty[^0-9]{0,16}(\d{1,2})\s*months?\b/i)
  if (warranty) {
    const value = Number(warranty[1])
    if (value >= 0 && value <= 36) intent.patch.warranty_min_months = value
  }

  // Screen size.
  const screen = text.match(/\b(\d{2}(?:\.\d)?)\s*(?:inch(?:es)?|in\b|"|”|″)/i)
  if (screen) {
    const value = Number(screen[1])
    if (value >= 10 && value <= 20) {
      const before = lower.slice(Math.max(0, (screen.index ?? 0) - 18), screen.index ?? 0)
      const after = lower.slice((screen.index ?? 0) + screen[0].length, (screen.index ?? 0) + screen[0].length + 18)
      if (/\b(?:under|below|less|max|up\s*to|<=)\s*$/.test(before) || /^\s*or\s+smaller/.test(after)) {
        intent.patch.screen_max_in = value
      } else if (/\b(?:above|over|more\s+than|at\s+least|min)\s*$/.test(before) || /^\s*(?:or\s+(?:bigger|larger|more)|\+)/.test(after)) {
        intent.patch.screen_min_in = value
      } else {
        intent.patch.screen_min_in = value
        intent.patch.screen_max_in = value
      }
    }
  }

  // OS.
  if (/\bwindows\b/i.test(text)) intent.patch.os = "Windows"
  else if (/\b(?:macos|mac\s*os)\b/i.test(text)) intent.patch.os = "macOS"
  else if (/\b(?:linux|ubuntu)\b/i.test(text)) intent.patch.os = "Linux"
  else if (/\bchrome\s*os\b/i.test(text)) intent.patch.os = "ChromeOS"

  // Laptop intent + obvious out-of-scope guard.
  const mentionsLaptopWord = /\b(?:laptop|notebook|computer|macbook|chromebook)\b/i.test(text)
  intent.mentionsLaptop = mentionsLaptopWord || Object.keys(intent.patch).length > 0
  const hardOutOfScope = OUT_OF_SCOPE_HARD_PATTERNS.some((pattern) => pattern.test(text))
  const otherOutOfScope = OUT_OF_SCOPE_PATTERNS.some((pattern) => pattern.test(text))
  // Explicit advice/poem/loan asks are out of scope even if they mention a
  // laptop; other-category product asks (phone, TV...) are out of scope when
  // the shopper is not asking about a laptop at all.
  if (hardOutOfScope || (otherOutOfScope && !mentionsLaptopWord)) {
    intent.obviousOutOfScope = true
  }
  return intent
}

// ---------------------------------------------------------------------------
// Constraint merging, refinements, and requirement chips
// ---------------------------------------------------------------------------

function definedEntries<T extends object>(input: T): Partial<T> {
  const result: Partial<T> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      ;(result as Record<string, unknown>)[key] = value
    }
  }
  return result
}

export function mergeAiConstraints(
  base: AiConstraints,
  patch: Partial<AiConstraints>
): AiConstraints {
  const parsed = aiConstraintsSchema.parse({
    ...base,
    ...definedEntries(patch),
  })
  return parsed
}

/**
 * Applies a rule-based intent (including refinement deltas that depend on the
 * previous top recommendation) to the current constraints.
 */
export function applyRuleIntent(
  base: AiConstraints,
  intent: RuleIntent,
  lastTop?: AiDiscoveryState["last_top"]
): AiConstraints {
  const patch: Partial<AiConstraints> = { ...intent.patch }
  if (intent.refinement === "cheaper" && lastTop?.price_paise) {
    // Round down to the nearest ₹100 (10,000 paise) so budgets stay clean whole rupees.
    const target = Math.max(100_00, Math.floor((lastTop.price_paise * 0.9) / 10_000) * 10_000)
    patch.budget_max_paise = Math.min(base.budget_max_paise ?? Number.MAX_SAFE_INTEGER, target)
  } else if (intent.refinement === "lighter") {
    const target = lastTop?.weight_kg
      ? Math.max(1.0, Math.round((lastTop.weight_kg - 0.2) * 10) / 10)
      : 1.5
    patch.weight_max_kg = Math.min(base.weight_max_kg ?? Number.MAX_SAFE_INTEGER, target)
  } else if (intent.refinement === "more_battery") {
    const target = Math.min(98, Math.max(85, (lastTop?.battery_health_pct ?? 82) + 3))
    patch.battery_min_pct = Math.max(base.battery_min_pct ?? 0, target)
  } else if (intent.refinement === "better_gpu") {
    patch.gpu_required = true
    patch.gpu_type = "dedicated"
  }
  return mergeAiConstraints(base, patch)
}

export function nextDiscoveryQuestion(input: {
  constraints: AiConstraints
  discovery: AiDiscoveryState
  justSkipped?: boolean
  justNotSureUseCase?: boolean
}): {
  question_id: AiDiscoveryQuestionId | null
  text: string
  chips: string[]
  proceed: boolean
} {
  const { constraints, discovery } = input
  const proceed: {
    question_id: AiDiscoveryQuestionId | null
    text: string
    chips: string[]
    proceed: boolean
  } = { question_id: null, text: "", chips: [], proceed: true }
  if (
    input.justSkipped ||
    discovery.skipped ||
    discovery.clarification_count >= 3
  ) {
    return proceed
  }
  const ask = (id: AiDiscoveryQuestionId) => {
    const question = AI_DISCOVERY_QUESTIONS[id]
    return {
      question_id: id,
      text: question.text,
      chips: [...question.chips, AI_DISCOVERY_SKIP_CHIP],
      proceed: false,
    }
  }

  if (constraints.use_cases.length === 0) {
    if (input.justNotSureUseCase || discovery.not_sure_use_case) return proceed
    return ask("q1_use_case")
  }

  const needsPortability = constraints.use_cases.some((useCase) => useCase !== "gaming")
  if (needsPortability) {
    const travelKnown =
      Boolean(discovery.desk_only) ||
      Boolean(discovery.travel_daily) ||
      Boolean(discovery.travel_not_sure) ||
      constraints.weight_max_kg !== null
    if (!travelKnown) return ask("q2_travel")
    if (discovery.travel_daily) {
      const batteryKnown =
        Boolean(discovery.battery_full_day) ||
        Boolean(discovery.battery_not_sure) ||
        Boolean(discovery.performance_priority) ||
        constraints.battery_min_pct !== null
      if (!batteryKnown) return ask("q2_battery")
    }
  }
  return proceed
}

export function questionUsesJargon(
  question: string,
  allowedTerms: RuleIntent["mentionTerms"]
): boolean {
  const checks: Array<{ pattern: RegExp; allowed: boolean }> = [
    { pattern: /\b(?:ram|memory)\b/i, allowed: allowedTerms.ram },
    { pattern: /\b(?:ssd|hdd|nvme|storage|emmc)\b/i, allowed: allowedTerms.storage },
    { pattern: /\b(?:gpu|graphics|vram)\b/i, allowed: allowedTerms.gpu },
    {
      pattern: /\b(?:processor|cpu|intel|amd|ryzen|core\s+i[3579]|snapdragon)\b/i,
      allowed: allowedTerms.processor,
    },
  ]
  return checks.some(({ pattern, allowed }) => !allowed && pattern.test(question))
}

export function describeRequirementChips(
  constraints: AiConstraints,
  discovery?: Partial<AiDiscoveryState>
): string[] {
  const chips: string[] = []
  for (const useCase of constraints.use_cases) {
    const labels: Record<UseCaseSlug, string> = {
      gaming: "Gaming",
      student: "Student & college",
      business: "Office & business",
      creator: "Photo / video editing",
      coding: "Coding",
    }
    chips.push(labels[useCase])
  }
  if (constraints.budget_max_paise !== null && constraints.budget_min_paise !== null) {
    chips.push(
      `${formatInr(constraints.budget_min_paise)} – ${formatInr(constraints.budget_max_paise)}`
    )
  } else if (constraints.budget_max_paise !== null) {
    chips.push(`Under ${formatInr(constraints.budget_max_paise)}`)
  } else if (constraints.budget_min_paise !== null) {
    chips.push(`Above ${formatInr(constraints.budget_min_paise)}`)
  }
  if (discovery?.travel_daily) chips.push("Travels daily")
  if (discovery?.desk_only) chips.push("Mostly at a desk")
  if (discovery?.battery_full_day) chips.push("Full-day battery")
  else if (constraints.battery_min_pct !== null) {
    chips.push(`Battery ≥ ${constraints.battery_min_pct}%`)
  } else if (discovery?.performance_priority) chips.push("Performance first")
  if (constraints.weight_max_kg !== null) {
    chips.push(
      constraints.weight_max_kg <= 1.6
        ? `Lightweight (≤ ${constraints.weight_max_kg} kg)`
        : `≤ ${constraints.weight_max_kg} kg`
    )
  }
  if (constraints.ram_min_gb !== null) chips.push(`${constraints.ram_min_gb} GB RAM`)
  if (constraints.storage_min_gb !== null) chips.push(`${constraints.storage_min_gb} GB storage`)
  if (constraints.gpu_type === "dedicated" || constraints.gpu_required) chips.push("Dedicated graphics")
  if (constraints.brands.length > 0) chips.push(`${constraints.brands.join(" / ")} only`)
  else if ((constraints.preferred_brands ?? []).length > 0) {
    chips.push(`Prefers ${(constraints.preferred_brands ?? []).join(" / ")}`)
  }
  if (constraints.grades.length > 0) chips.push(`Grade ${constraints.grades.join("/")}`)
  if (constraints.warranty_min_months !== null) {
    chips.push(`${constraints.warranty_min_months}+ months warranty`)
  }
  if (constraints.screen_min_in !== null && constraints.screen_max_in !== null) {
    if (constraints.screen_min_in === constraints.screen_max_in) {
      chips.push(`${constraints.screen_min_in}" screen`)
    } else {
      chips.push(`${constraints.screen_min_in}–${constraints.screen_max_in}" screen`)
    }
  } else if (constraints.screen_min_in !== null) {
    chips.push(`${constraints.screen_min_in}"+ screen`)
  } else if (constraints.screen_max_in !== null) {
    chips.push(`≤ ${constraints.screen_max_in}" screen`)
  }
  if (constraints.os) chips.push(constraints.os)
  return Array.from(new Set(chips))
}

export function constraintLabelForFailure(key: string, constraints: AiConstraints): string {
  switch (key) {
    case "budget_max_paise":
      return constraints.budget_max_paise !== null
        ? `budget under ${formatInr(constraints.budget_max_paise)}`
        : "budget"
    case "budget_min_paise":
      return constraints.budget_min_paise !== null
        ? `minimum price ${formatInr(constraints.budget_min_paise)}`
        : "minimum price"
    case "use_cases":
      return constraints.use_cases.length > 0
        ? `use case (${constraints.use_cases.join(", ")})`
        : "use case"
    case "ram_min_gb":
      return `${constraints.ram_min_gb ?? ""} GB RAM`
    case "storage_min_gb":
      return `${constraints.storage_min_gb ?? ""} GB storage`
    case "gpu_required":
    case "gpu_type":
      return "dedicated graphics"
    case "brands":
      return `${constraints.brands.join(" or ")} only`
    case "preferred_brands":
      return "brand preference"
    case "weight_max_kg":
      return `weight under ${constraints.weight_max_kg ?? ""} kg`
    case "battery_min_pct":
      return `at least ${constraints.battery_min_pct ?? ""}% battery health`
    case "grades":
      return `grade ${constraints.grades.join("/")}`
    case "warranty_min_months":
      return `at least ${constraints.warranty_min_months ?? ""} months warranty`
    case "screen_min_in":
      return `screen at least ${constraints.screen_min_in ?? ""} inch`
    case "screen_max_in":
      return `screen up to ${constraints.screen_max_in ?? ""} inch`
    case "os":
      return `${constraints.os ?? ""} OS`
    default:
      return key
  }
}

export function normalizeConstraints(input: unknown): AiConstraints {
  if (!input || typeof input !== "object") return { ...EMPTY_AI_CONSTRAINTS }
  const record = input as Record<string, unknown>
  const clean: Record<string, unknown> = {}
  for (const key of Object.keys(EMPTY_AI_CONSTRAINTS)) {
    if (key in record && record[key] !== undefined) clean[key] = record[key]
  }
  const parsed = aiConstraintsSchema.safeParse({ ...EMPTY_AI_CONSTRAINTS, ...clean })
  return parsed.success ? parsed.data : { ...EMPTY_AI_CONSTRAINTS }
}

/** Rebuilds the persisted discovery state from a turn's `extracted_constraints._discovery`. */
export function readAiDiscoveryState(input: unknown): AiDiscoveryState {
  const base = defaultAiDiscoveryState()
  let record: Record<string, unknown> | null = null
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const source = input as Record<string, unknown>
    const nested = source._discovery
    record =
      nested && typeof nested === "object" && !Array.isArray(nested)
        ? (nested as Record<string, unknown>)
        : source
  }
  if (!record) return base
  return {
    ...base,
    clarification_count: Number.isFinite(Number(record.clarification_count))
      ? Math.max(0, Math.min(3, Number(record.clarification_count)))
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
        ? (record.last_top as AiDiscoveryState["last_top"])
        : null,
    last_relaxations: Array.isArray(record.last_relaxations)
      ? (record.last_relaxations as AiDiscoveryState["last_relaxations"])
      : [],
    last_failed_constraints: Array.isArray(record.last_failed_constraints)
      ? (record.last_failed_constraints as unknown[]).map(String)
      : [],
    shown_product_ids: Array.isArray(record.shown_product_ids)
      ? (record.shown_product_ids as unknown[]).map(String).filter(Boolean).slice(-40)
      : [],
  }
}

/** Removes the named hard constraints (used only when the user chooses a relaxation). */
export function removeAiConstraintKeys(
  constraints: AiConstraints,
  keys: string[]
): AiConstraints {
  const next: AiConstraints = { ...constraints, use_cases: [...constraints.use_cases], brands: [...constraints.brands], preferred_brands: [...(constraints.preferred_brands ?? [])], grades: [...constraints.grades] }
  for (const key of keys) {
    switch (key) {
      case "budget_max_paise":
        next.budget_max_paise = null
        break
      case "budget_min_paise":
        next.budget_min_paise = null
        break
      case "use_cases":
        next.use_cases = []
        break
      case "ram_min_gb":
        next.ram_min_gb = null
        break
      case "storage_min_gb":
        next.storage_min_gb = null
        break
      case "gpu_required":
      case "gpu_type":
        next.gpu_required = false
        next.gpu_type = null
        break
      case "brands":
        next.brands = []
        break
      case "preferred_brands":
        next.preferred_brands = []
        break
      case "weight_max_kg":
        next.weight_max_kg = null
        break
      case "battery_min_pct":
        next.battery_min_pct = null
        break
      case "grades":
        next.grades = []
        break
      case "warranty_min_months":
        next.warranty_min_months = null
        break
      case "screen_min_in":
        next.screen_min_in = null
        break
      case "screen_max_in":
        next.screen_max_in = null
        break
      case "os":
        next.os = null
        break
      default:
        break
    }
  }
  return next
}
