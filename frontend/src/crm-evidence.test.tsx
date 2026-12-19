import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

const state = vi.hoisted(() => ({ queries: {} as Record<string, unknown> }));
vi.mock("./auth", () => ({
  useAuth: () => ({
    session: { access_token: "test" },
    staff: { role: "agent" },
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) =>
    state.queries[queryKey[0]] ?? { isPending: true },
  useMutation: () => ({ isPending: false }),
  useQueryClient: () => ({
    invalidateQueries: vi.fn(),
    refetchQueries: vi.fn(),
  }),
}));
import { FollowUpExecution } from "./crm";

const id = "11111111-1111-4111-8111-111111111111";
function markup(node: React.ReactNode) {
  return renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);
}
const success = (data: unknown) => ({
  data,
  isPending: false,
  isError: false,
  refetch: vi.fn(),
});

describe("CRM evidence", () => {
  it("separates completed CRM tasks from unavailable execution and delivery", () => {
    state.queries[`/follow-ups/${id}/execution`] = success({
      jobs: [],
      messages: [],
    });
    const html = markup(
      <FollowUpExecution id={id} taskStatus="completed" finishedAt={null} />,
    );
    expect(html).toContain(
      "Task completion does not confirm WhatsApp delivery",
    );
    expect(html).toContain("Background execution evidence unavailable");
    expect(html).toContain("delivery evidence unavailable");
  });
  it("presents actual job and delivery timestamps without inferring delivery", () => {
    state.queries[`/follow-ups/${id}/execution`] = success({
      jobs: [
        {
          id,
          status: "queued",
          attempts: 1,
          run_at: "2026-12-18T12:00:00Z",
          last_error_code: "POLICY_DEFERRED",
        },
      ],
      messages: [
        {
          id,
          status: "sent",
          submission_outcome: "accepted",
          provider_accepted_at: "2026-12-18T12:01:00Z",
        },
      ],
    });
    const html = markup(<FollowUpExecution id={id} taskStatus="scheduled" />);
    expect(html).toContain("POLICY_DEFERRED");
    expect(html).toContain("Deferred:");
    expect(html).toContain("Original due time");
    expect(html).toContain("Next execution");
    expect(html).toContain("Accepted");
    expect(html).not.toContain("Delivered:");
    expect(html).toContain("Delivery unconfirmed");
  });
  it("keeps completed job evidence separate from delivery", () => {
    state.queries[`/follow-ups/${id}/execution`] = success({
      jobs: [
        {
          id,
          status: "completed",
          attempts: 1,
          run_at: "2026-12-18T12:00:00Z",
        },
      ],
      messages: [],
    });
    const html = markup(<FollowUpExecution id={id} taskStatus="completed" />);
    expect(html).toContain("Evidence unavailable");
    expect(html).toContain("Execution details");
  });
});
