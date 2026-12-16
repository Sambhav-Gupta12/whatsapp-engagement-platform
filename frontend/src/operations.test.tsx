import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("./feature-core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./feature-core")>();
  return {
    ...actual,
    useRecord: (path: string) => ({
      isPending: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      data:
        path === "/admin/operations"
          ? {
              asOf: "2026-12-16T00:00:00Z",
              counts: [
                { type: "campaign_dispatch", status: "failed", count: 2 },
              ],
              jobs: [
                {
                  id: "job-123",
                  type: "campaign_dispatch",
                  status: "failed",
                  attempts: 2,
                  max_attempts: 5,
                  run_at: "2026-12-16T00:00:00Z",
                  finished_at: "2026-12-16T00:01:00Z",
                  lease_expires_at: null,
                  last_error_code: "POLICY_BLOCKED",
                },
              ],
              expiredLeases: 0,
              deferredJobs: 1,
              recurringDue: 0,
              lastJobUpdateAt: null,
            }
          : { items: [] },
    }),
  };
});
import { OperationsPage } from "./part3";
describe("Operations monitoring", () => {
  it("renders structured status and attempt columns with no primary raw JSON", () => {
    const html = renderToStaticMarkup(<OperationsPage />);
    expect(html).toContain("Campaign Dispatch");
    expect(html).toContain("2 / 5");
    expect(html).toContain("Scheduled");
    expect(html).toContain("Failed");
    expect(html).toContain("Diagnostic payload");
    expect(html.indexOf("<table")).toBeLessThan(
      html.indexOf("Diagnostic payload"),
    );
  });
});
