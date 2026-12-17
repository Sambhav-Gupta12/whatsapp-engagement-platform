import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "./api";
import {
  consentEvidenceValid,
  futureLocalDate,
  localDateTimeMinimum,
  manualReplyAvailability,
  messageStatusLabel,
  nextLeadStatuses,
  templateMappingComplete,
} from "./feature-rules";

afterEach(() => vi.unstubAllGlobals());

describe("communication presentation", () => {
  it("shows uncertain submission evidence over queued reservation status", () => {
    expect(messageStatusLabel("queued", "uncertain")).toBe(
      "Uncertain — verify before retry",
    );
    expect(messageStatusLabel("queued", "reserved")).toBe("queued");
  });
  const now = Date.parse("2026-12-16T10:00:00Z");
  const allowed = {
    open: true,
    admin: false,
    assigned: true,
    consent: "granted",
    latestInboundAt: now - 60_000,
    now,
  };
  it("requires an open conversation, consent, a current inbound window, and agent assignment", () => {
    expect(manualReplyAvailability(allowed).allowed).toBe(true);
    for (const change of [
      { assigned: false },
      { open: false },
      { consent: "revoked" },
      { latestInboundAt: now - 24 * 60 * 60 * 1000 },
    ]) {
      expect(manualReplyAvailability({ ...allowed, ...change }).allowed).toBe(
        false,
      );
    }
  });
  it("allows an admin to reply without assignment or human takeover", () => {
    expect(
      manualReplyAvailability({ ...allowed, admin: true, assigned: false })
        .allowed,
    ).toBe(true);
  });
  it("does not treat future or unknown inbound timestamps as a service window", () => {
    expect(
      manualReplyAvailability({ ...allowed, latestInboundAt: now + 1000 })
        .allowed,
    ).toBe(false);
    expect(
      manualReplyAvailability({ ...allowed, latestInboundAt: undefined })
        .allowed,
    ).toBe(false);
  });
});

describe("lead and scheduling validation", () => {
  it("computes a local datetime minimum from the browser offset", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const expected = new Date(
      now.getTime() + 60_000 - now.getTimezoneOffset() * 60_000,
    )
      .toISOString()
      .slice(0, 16);
    expect(localDateTimeMinimum(now)).toBe(expected);
  });
  it("allows only documented lead stage changes", () => {
    expect(nextLeadStatuses("new")).toEqual(["contacted", "lost"]);
    expect(nextLeadStatuses("qualified")).toEqual(["converted", "lost"]);
    expect(nextLeadStatuses("converted")).toEqual([]);
    expect(nextLeadStatuses("lost")).toEqual([]);
  });
  it("rejects empty, invalid and past schedule values", () => {
    const now = Date.parse("2026-12-16T10:00:00Z");
    expect(futureLocalDate("", now)).toBe(false);
    expect(futureLocalDate("invalid", now)).toBe(false);
    expect(futureLocalDate("2026-12-16T09:00", now)).toBe(false);
    expect(futureLocalDate("2026-12-17T09:00", now)).toBe(true);
  });
});

describe("consent and campaign forms", () => {
  it("requires evidence and admin role for a consent grant", () => {
    expect(
      consentEvidenceValid("granted", "web_form", "form-42", "admin"),
    ).toBe(true);
    expect(
      consentEvidenceValid("granted", "web_form", "form-42", "agent"),
    ).toBe(false);
    expect(
      consentEvidenceValid(
        "revoked",
        "customer_request",
        "conversation-4",
        "agent",
      ),
    ).toBe(true);
    expect(
      consentEvidenceValid("revoked", "customer_request", "  ", "agent"),
    ).toBe(false);
  });
  it("requires approved marketing templates and mapped body parameters", () => {
    const template = {
      approval_status: "approved",
      category: "marketing",
      components: [{ type: "BODY", text: "Hello {{1}} about {{2}}" }],
    };
    expect(templateMappingComplete(template, { "1": "display_name" })).toBe(
      false,
    );
    expect(
      templateMappingComplete(template, {
        "1": "display_name",
        "2": "current_interest",
      }),
    ).toBe(true);
    expect(
      templateMappingComplete(
        { ...template, approval_status: "pending" },
        { "1": "display_name", "2": "current_interest" },
      ),
    ).toBe(false);
  });
});

describe("mutation transport", () => {
  it("keeps the same idempotency key when a logical reply is retried", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        json: async () => ({
          error: { code: "DEPENDENCY_UNAVAILABLE", message: "Try later" },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ duplicate: true }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const options = { idempotencyKey: "reply_key_123" };
    await expect(
      apiRequest(
        "POST",
        "/conversations/123/replies",
        "token",
        { body: "Hello" },
        options,
      ),
    ).rejects.toMatchObject({ code: "DEPENDENCY_UNAVAILABLE" });
    await apiRequest(
      "POST",
      "/conversations/123/replies",
      "token",
      { body: "Hello" },
      options,
    );
    expect(fetchMock.mock.calls[0][1].headers["Idempotency-Key"]).toBe(
      "reply_key_123",
    );
    expect(fetchMock.mock.calls[1][1].headers["Idempotency-Key"]).toBe(
      "reply_key_123",
    );
    expect(fetchMock.mock.calls[1][1].body).toBe(
      fetchMock.mock.calls[0][1].body,
    );
  });
  it("sends raw CSV and preserves policy errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        error: { code: "CAMPAIGN_POLICY", message: "Template is unapproved" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      apiRequest(
        "POST",
        "/customers/import",
        "token",
        "phone,display_name\n+12025550123,Test",
        { contentType: "text/csv" },
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "CAMPAIGN_POLICY",
      message: "Template is unapproved",
    });
    expect(fetchMock.mock.calls[0][1].body).toContain("phone,display_name");
    expect(fetchMock.mock.calls[0][1].headers["Content-Type"]).toBe("text/csv");
  });
});
