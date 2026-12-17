import { describe, expect, it } from "vitest";
import { messageContent } from "./message-content";

describe("message history content", () => {
  it("renders the exact text snapshot object that crashed Inbox", () => {
    expect(
      messageContent({
        message_type: "template",
        rendered_content: { text: "Hello customer", type: "BODY" },
      }),
    ).toBe("Hello customer");
  });
  it("renders resolved template components and buttons", () => {
    expect(
      messageContent({
        message_type: "template",
        rendered_content: [
          { type: "HEADER", text: "Offer" },
          { type: "BODY", text: "Hi Sam, save 10%" },
          { type: "BUTTONS", buttons: ["View offer"] },
        ],
      }),
    ).toBe("Offer\nHi Sam, save 10%\nView offer");
  });
  it("renders ordinary and automated text without exposing objects", () => {
    expect(messageContent({ message_type: "text", body: "Manual reply" })).toBe(
      "Manual reply",
    );
    expect(
      messageContent({
        message_type: "text",
        rendered_content: { text: "AI reply" },
      }),
    ).toBe("AI reply");
    expect(
      messageContent({ message_type: "image", body: { unexpected: true } }),
    ).toBe("Content unavailable");
  });
});
