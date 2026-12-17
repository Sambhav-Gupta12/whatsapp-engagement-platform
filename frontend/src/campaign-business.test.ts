import { describe, expect, it } from "vitest";
import { businessReason, recurrenceDate } from "./campaigns";

describe("campaign business presentation", () => {
  it("labels recipient suppression while retaining a readable fallback", () => {
    expect(businessReason("CONSENT_REQUIRED")).toBe("Consent required");
    expect(businessReason("provider_rejected")).toBe("provider rejected");
  });
  it("formats occurrence instants in the configured timezone", () => {
    const instant = "2026-12-18T00:30:00Z";
    expect(recurrenceDate(instant, "Asia/Kolkata")).not.toBe(
      recurrenceDate(instant, "America/Los_Angeles"),
    );
  });
});
