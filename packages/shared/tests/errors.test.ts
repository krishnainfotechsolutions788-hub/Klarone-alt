import { describe, expect, it } from "vitest"
import { API_ERROR_STATUS, errorBody } from "../src/index.js"

describe("API error catalogue", () => {
  it("keeps the documented HTTP statuses", () => {
    expect(API_ERROR_STATUS.VALIDATION_ERROR).toBe(400)
    expect(API_ERROR_STATUS.FORBIDDEN).toBe(403)
    expect(API_ERROR_STATUS.UNPROCESSABLE).toBe(422)
    expect(API_ERROR_STATUS.AI_KILL_SWITCH).toBe(503)
  })

  it("builds the standard error body", () => {
    expect(
      errorBody("UNPROCESSABLE", "Cash on Delivery is not available.", "req_1", {
        reason: "over_cod_cap",
      })
    ).toEqual({
      error: {
        code: "UNPROCESSABLE",
        message: "Cash on Delivery is not available.",
        details: { reason: "over_cod_cap" },
        request_id: "req_1",
      },
    })
  })
})
