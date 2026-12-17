import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CampaignEligibility } from "./campaigns";

describe("campaign eligibility", () => {
  it("renders counts, reason and next evaluation as structured content", () => {
    const html = renderToStaticMarkup(
      <CampaignEligibility
        preview={{
          segmentCount: 101,
          eligibleNow: 99,
          deferredNow: 1,
          policyBlockedNow: 1,
          recipientEligibilityLimit: 100,
          recipientEligibility: [
            {
              customerId: "id-1",
              displayName: "Sample Customer",
              status: "deferred",
              reason: "COOLDOWN",
              nextAt: "2026-12-18T08:00:00Z",
            },
          ],
        }}
      />,
    );
    expect(html).toContain("Targeted: 101");
    expect(html).toContain("Proactive cooldown");
    expect(html).toContain("Sample Customer");
    expect(html).toContain("Showing the first 100 customers.");
    expect(html).toContain("<table");
    expect(html).not.toContain("result-json");
  });
});
