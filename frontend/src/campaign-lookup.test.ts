import { describe, expect, it } from "vitest";
import { campaignEntityLabel, campaignEntityNames } from "./campaign-lookup";

describe("campaign entity names", () => {
  it("resolves live and mock campaign references from shared lookup data", () => {
    const segments = campaignEntityNames([
      { id: "live-segment", name: "Returning customers" },
      { id: "mock-segment", name: "Demo audience" },
    ]);
    const templates = campaignEntityNames([
      { id: "live-template", name: "holiday_offer" },
      { id: "mock-template", name: "demo_greeting" },
    ]);
    expect(campaignEntityLabel(segments, "live-segment", "segment")).toBe(
      "Returning customers",
    );
    expect(campaignEntityLabel(templates, "mock-template", "template")).toBe(
      "demo_greeting",
    );
    expect(campaignEntityLabel(segments, "mock-segment", "segment")).toBe(
      "Demo audience",
    );
    expect(campaignEntityLabel(templates, "live-template", "template")).toBe(
      "holiday_offer",
    );
  });

  it("uses readable fallbacks for missing or unusable entities", () => {
    const names = campaignEntityNames([{ id: "archived", name: "  " }]);
    expect(campaignEntityLabel(names, "archived", "segment")).toBe(
      "Unavailable segment",
    );
    expect(campaignEntityLabel(names, "deleted", "template")).toBe(
      "Unavailable template",
    );
  });
});
