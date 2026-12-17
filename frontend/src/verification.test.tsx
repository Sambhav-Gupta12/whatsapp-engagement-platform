import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { apiGet, ApiError } from "./api";

const state = vi.hoisted(() => ({
  auth: {
    session: null as null | { access_token: string },
    staff: null as null | {
      userId: string;
      displayName: string;
      role: "admin" | "agent";
    },
    loading: false,
    error: null as string | null,
  },
  queries: {} as Record<string, unknown>,
}));
vi.mock("./auth", () => ({
  useAuth: () => ({ ...state.auth, signIn: vi.fn(), signOut: vi.fn() }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) =>
    state.queries[queryKey[0]],
}));
import { App } from "./pages";

function page(path = "/") {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}
afterEach(() => {
  state.auth = { session: null, staff: null, loading: false, error: null };
  state.queries = {};
  vi.unstubAllGlobals();
});

describe("authenticated routes", () => {
  it("renders the backend messaging mode", () => {
    state.auth.session = { access_token: "test" };
    state.auth.staff = { userId: "1", displayName: "Agent", role: "agent" };
    state.queries["/config/messaging"] = {
      data: { mode: "restricted_live_test" },
    };
    expect(page("/operations")).toContain("Restricted Live Test");
  });
  it("shows sign-in without a session", () => {
    expect(page("/operations")).toContain("Welcome back");
  });
  it("shows loading during session restoration", () => {
    state.auth.loading = true;
    expect(page()).toContain("Loading workspace");
  });
  it("blocks an agent from admin pages", () => {
    state.auth.session = { access_token: "test" };
    state.auth.staff = { userId: "1", displayName: "Agent", role: "agent" };
    expect(page("/operations")).toContain("Access denied");
  });
  it("shows a recoverable profile error", () => {
    state.auth.session = { access_token: "test" };
    state.auth.error = "Profile unavailable";
    expect(page()).toContain("Profile unavailable");
  });
});

describe("overview states", () => {
  function admin() {
    state.auth.session = { access_token: "test" };
    state.auth.staff = { userId: "1", displayName: "Admin", role: "admin" };
    state.queries["/config/messaging"] = { data: { mode: "mock_demo" } };
  }
  it("shows loading skeletons", () => {
    admin();
    state.queries.overview = { isPending: true };
    expect(page()).toContain("skeleton");
  });
  it("shows a recoverable analytics error", () => {
    admin();
    state.queries.overview = {
      isPending: false,
      isError: true,
      error: new Error("Service unavailable"),
    };
    expect(page()).toContain("Try again");
  });
  it("shows backend values and empty states", () => {
    admin();
    state.queries.overview = {
      isPending: false,
      isError: false,
      data: {
        filters: {
          start: "2026-12-10",
          end: "2026-12-17",
          timezone: "Asia/Kolkata",
          scope: "mock",
        },
        outreach: {
          uniqueTargetedCustomers: 40,
          reservedMessages: 30,
          acceptedMessages: 20,
          deliveredMessages: 15,
          uncertainMessages: 2,
        },
        engagement: {
          uniqueRespondingCustomers: 5,
          campaignResponseRate: 12.5,
        },
        crm: {
          newLeads: 3,
          convertedTransitions: 1,
          currentActiveLeads: 4,
          currentStatusDistribution: {},
          cohortConversionRate: null,
        },
        automation: {
          acceptedAutonomousReplies: 2,
          autonomousReservations: 3,
          humanReplies: 1,
          handoffs: 0,
          handlingRate: null,
        },
        followUps: { overdueCurrent: 0, scheduledCurrent: 2 },
      },
    };
    state.queries.trends = {
      isPending: false,
      isError: false,
      data: { buckets: [] },
    };
    state.queries.campaigns = {
      isPending: false,
      isError: false,
      data: { items: [] },
    };
    state.queries["dashboard-operations"] = {
      isPending: false,
      isError: false,
      data: {
        counts: [
          { status: "failed", count: 2 },
          { status: "failed", count: 3 },
        ],
      },
    };
    const html = page();
    expect(html).toContain("12.5%");
    expect(html).toContain("Outreach in period");
    expect(html).not.toContain("Daily outreach");
    expect(html).toContain("Inbound responders");
    expect(html).toContain("Created cohort conversion");
    expect(html).toContain("No campaigns in this period");
    expect(html).toContain("No engagement data in this period");
    expect(html).toContain("5 failed jobs now.");
    expect(html).toContain("Message performance");
    expect(html).toContain(
      "Campaign targets and all outbound message events in period",
    );
    (
      state.queries.overview as { data: { filters: { scope: string } } }
    ).data.filters.scope = "live";
    expect(page()).toContain("Live evidence");
    expect(page()).not.toContain("Simulated mock data");
  });
});

describe("API client", () => {
  it("sends bearer auth and query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ staff: { role: "admin" } }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await apiGet("/auth/me", "staff-token", { page: 2 });
    expect(fetchMock.mock.calls[0][0].toString()).toContain("page=2");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(
      "Bearer staff-token",
    );
  });
  it("maps forbidden errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({
          error: { code: "FORBIDDEN", message: "Denied" },
        }),
      }),
    );
    await expect(apiGet("/analytics/overview", "token")).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
      message: "Denied",
    } satisfies Partial<ApiError>);
  });
});
