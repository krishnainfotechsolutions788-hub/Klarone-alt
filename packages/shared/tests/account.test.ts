import { describe, expect, it } from "vitest";
import {
  CANCEL_REQUEST_REASONS,
  CANCEL_REQUEST_REASON_VALUES,
  RETURN_REQUEST_REASONS,
  RETURN_REQUEST_REASON_VALUES,
} from "../src/index.js";

describe("post-purchase request reason catalogues", () => {
  it("keeps cancel and return reason values unique and non-empty", () => {
    for (const list of [CANCEL_REQUEST_REASON_VALUES, RETURN_REQUEST_REASON_VALUES]) {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list).size).toBe(list.length);
      for (const value of list) {
        expect(value).toMatch(/^[a-z][a-z0-9_]*$/);
      }
    }
  });

  it("exposes matching labels for every reason value", () => {
    for (const option of [...CANCEL_REQUEST_REASONS, ...RETURN_REQUEST_REASONS]) {
      expect(option.label.trim().length).toBeGreaterThan(0);
    }
    expect(CANCEL_REQUEST_REASON_VALUES).toContain("changed_mind");
    expect(RETURN_REQUEST_REASON_VALUES).toContain("damaged_on_arrival");
    expect(RETURN_REQUEST_REASON_VALUES).not.toContain("other_cancel" as never);
  });
});
