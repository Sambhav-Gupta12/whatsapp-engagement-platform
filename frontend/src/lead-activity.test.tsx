import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { LeadActivity } from "./lead-activity";
it("renders contract fields and hides arbitrary JSON", () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <LeadActivity
        activity={{
          activity_type: "note",
          notes: "Customer requested callback",
          occurred_at: "2026-12-22T05:30:00Z",
          details: { secret: "DO_NOT_RENDER" },
        }}
      />
    </MemoryRouter>,
  );
  expect(html).toContain("Customer requested callback");
  expect(html).not.toContain("[object Object]");
  expect(html).not.toContain("DO_NOT_RENDER");
});
it("handles missing and unknown activity data", () =>
  expect(
    renderToStaticMarkup(
      <MemoryRouter>
        <LeadActivity activity={{ activity_type: "unknown", details: null }} />
      </MemoryRouter>,
    ),
  ).toContain("Activity recorded"));
