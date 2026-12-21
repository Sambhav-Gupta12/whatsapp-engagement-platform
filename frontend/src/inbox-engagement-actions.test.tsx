import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { apiGet } from "./api";
import {
  EngagementDecisionControls,
  MemoryRefreshControl,
  processEngagementDecision,
  refreshEngagementMemory,
} from "./inbox-engagement-actions";
import { engagementDisplay } from "./engagement-display";

const id = "11111111-1111-4111-8111-111111111111";
const sourceId = "22222222-2222-4222-8222-222222222222";
const decision = { id: "decision", source_message_id: sourceId, action: "handoff" };

afterEach(() => vi.unstubAllGlobals());

it("renders separate engagement processing and read-only refresh controls", () => {
  const html = renderToStaticMarkup(
    <EngagementDecisionControls
      processing={true}
      refreshing={false}
      onProcess={() => undefined}
      onRefresh={() => undefined}
    />,
  );
  expect(html).toContain("Engagement decision");
  expect(html).toContain("Refresh decisions");
  expect(html).toMatch(/disabled=""[^>]*>Engagement decision/);
  expect(html).not.toMatch(/disabled=""[^>]*>Refresh decisions/);
});

it("keeps memory refresh state independent of engagement processing", () => {
  const memory = renderToStaticMarkup(
    <MemoryRefreshControl pending={true} onRefresh={() => undefined} />,
  );
  const engagement = renderToStaticMarkup(
    <EngagementDecisionControls
      processing={false}
      refreshing={false}
      onProcess={() => undefined}
      onRefresh={() => undefined}
    />,
  );
  expect(memory).toContain("Refreshing memory");
  expect(memory).toMatch(/disabled=""[^>]*>Refresh memory/);
  expect(engagement).not.toContain("disabled");
});

it("uses POST only for explicit processing and memory refresh, and GET for decision refresh", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => decision })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ stored: 1 }) })
    .mockResolvedValueOnce({ ok: true, json: async () => [decision] });
  vi.stubGlobal("fetch", fetchMock);

  await processEngagementDecision(id, "token");
  await refreshEngagementMemory(id, "token");
  const decisions = await apiGet<Array<typeof decision>>(
    `/engagement/conversations/${id}/decisions`, "token",
  );

  expect(fetchMock.mock.calls.map(([url, options]) => [
    new URL(url).pathname, options.method ?? "GET",
  ])).toEqual([
    [`/api/v1/engagement/conversations/${id}/process`, "POST"],
    [`/api/v1/engagement/conversations/${id}/memory/refresh`, "POST"],
    [`/api/v1/engagement/conversations/${id}/decisions`, "GET"],
  ]);
  expect(decisions).toEqual([decision]);
  expect(engagementDisplay(sourceId, decisions, null).current).toEqual(decision);
});
