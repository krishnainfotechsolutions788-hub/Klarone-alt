import { describe, expect, it } from "vitest"
import {
  EMPTY_AI_CONSTRAINTS,
  USE_CASE_LABELS,
  USE_CASE_SLUGS,
  aiConstraintsSchema,
} from "../src/index.js"

describe("aiConstraintsSchema", () => {
  it("accepts the empty constraint set", () => {
    const parsed = aiConstraintsSchema.parse(EMPTY_AI_CONSTRAINTS)
    expect(parsed).toEqual(EMPTY_AI_CONSTRAINTS)
  })

  it("accepts a plain-language budget + use case translated to constraints", () => {
    const parsed = aiConstraintsSchema.parse({
      ...EMPTY_AI_CONSTRAINTS,
      budget_max_paise: 5_000_000,
      use_cases: ["student"],
      weight_max_kg: 1.6,
      os: "Windows",
    })
    expect(parsed.budget_max_paise).toBe(5_000_000)
    expect(parsed.use_cases).toEqual(["student"])
  })

  it("rejects unknown use cases and non-paise (fractional) budgets", () => {
    expect(() =>
      aiConstraintsSchema.parse({
        ...EMPTY_AI_CONSTRAINTS,
        use_cases: ["photography"],
      })
    ).toThrow()
    expect(() =>
      aiConstraintsSchema.parse({
        ...EMPTY_AI_CONSTRAINTS,
        budget_max_paise: 50_000.5,
      })
    ).toThrow()
  })

  it("has a plain-language label for every use case slug", () => {
    for (const slug of USE_CASE_SLUGS) {
      expect(USE_CASE_LABELS[slug].length).toBeGreaterThan(0)
    }
  })
})
