import { describe, expect, it } from "vitest";
import { parseRecipientPage } from "./campaign-recipient-contract";
import { defaultEvidenceScope } from "./evidence-scope";
const id = "11111111-1111-4111-8111-111111111111";
describe("campaign recipient contract", () => {
  it("accepts empty drafts and paged recipient outcomes", () => {
    expect(parseRecipientPage({ items: [], total: 0 })).toEqual({
      items: [],
      total: 0,
    });
    const page = parseRecipientPage({
      items: [
        {
          id,
          customer_id: id,
          status: "reserved",
          outcome_code: null,
          created_at: "2026-12-01T00:00:00Z",
          updated_at: "2026-12-01T00:00:00Z",
          message: { id, status: "delivered", provider_message_id: null },
        },
      ],
      total: 12,
    });
    expect(page.items[0].message?.status).toBe("delivered");
    expect(page.total).toBe(12);
  });
  it("rejects malformed successes rather than displaying a false empty state", () => {
    expect(() => parseRecipientPage({ items: {}, total: 0 })).toThrow(
      /malformed/,
    );
    expect(() => parseRecipientPage({ items: [], total: -1 })).toThrow(
      /malformed/,
    );
  });
});
describe("runtime evidence scope", () => {
  it("uses mock for demo and live for both live modes", () => {
    expect(defaultEvidenceScope("mock_demo")).toBe("mock");
    expect(defaultEvidenceScope("restricted_live_test")).toBe("live");
    expect(defaultEvidenceScope("production_live")).toBe("live");
  });
});
