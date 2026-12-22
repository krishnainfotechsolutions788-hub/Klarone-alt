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
  weight_max_kg: null,
  battery_min_pct: null,
  grades: [],
  warranty_min_months: null,
  screen_min_in: null,
  screen_max_in: null,
  os: null,
}
