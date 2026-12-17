import { describe, expect, it } from "vitest";
import { articleSchema, count, percent, policyDraftSchema } from "./part3";

describe("Part 3 contract boundaries", () => {
  it("shows unavailable data rather than zero", () => {
    expect(count(null)).toBe("Unavailable");
    expect(percent(null)).toBe("Unavailable");
    expect(count(0)).toBe("0");
  });
  it("validates knowledge content and key", () => {
    const valid = {
      articleKey: "returns_policy",
      language: "en",
      title: "Returns",
      body: "Verified business fact",
      sourceReference: "Policy document",
    };
    expect(articleSchema.safeParse(valid).success).toBe(true);
    expect(
      articleSchema.safeParse({ ...valid, articleKey: "Bad Key" }).success,
    ).toBe(false);
    expect(
      articleSchema.safeParse({ ...valid, sourceReference: "" }).success,
    ).toBe(false);
  });
  it("rejects invalid communication settings before save", () => {
    const valid = {
      expectedVersion: 2,
      timezone: "Asia/Kolkata",
      contactDays: [1, 2, 3, 4, 5],
      contactStart: "09:00",
      contactEnd: "20:00",
      proactiveCooldownHours: "24",
      proactiveCustomerDailyCap: "3",
      proactiveDailyCap: "1000",
      operationalDailyCap: "1000",
    };
    expect(policyDraftSchema.safeParse(valid).success).toBe(true);
    expect(
      policyDraftSchema.safeParse({ ...valid, contactDays: [] }).success,
    ).toBe(false);
    expect(
      policyDraftSchema.safeParse({ ...valid, contactEnd: "08:00" }).success,
    ).toBe(false);
    expect(
      policyDraftSchema.safeParse({ ...valid, proactiveCustomerDailyCap: "0" })
        .success,
    ).toBe(false);
    expect(
      policyDraftSchema.safeParse({ ...valid, timezone: "Invalid/Zone" })
        .success,
    ).toBe(false);
    expect(
      policyDraftSchema.safeParse({ ...valid, expectedVersion: 0 }).success,
    ).toBe(false);
  });
});
