import { describe, expect, it } from "vitest";
import { parseResponse } from "./response-contracts";

describe("high risk response contracts", () => {
  it("preserves a legitimate empty history", () => {
    expect(
      parseResponse("/conversations/id/messages", { items: [], total: 0 }),
    ).toEqual({ items: [], total: 0 });
  });
  it("rejects malformed history instead of presenting it as empty", () => {
    expect(() =>
      parseResponse("/conversations/id/messages", { items: {}, total: 0 }),
    ).toThrow("invalid data");
  });
  it("rejects missing lead evidence and accepts empty evidence", () => {
    expect(() => parseResponse("/leads/id/evidence", { sources: [] })).toThrow(
      "invalid data",
    );
    expect(
      parseResponse("/leads/id/evidence", {
        sources: [],
        decisions: [],
        activities: [],
      }),
    ).toBeTruthy();
  });
});
