import { expect, it } from "vitest";
import { engagementDisplay } from "./engagement-display";

it("links the latest inbound to its own persisted decision", () => {
  const decisions = [{ source_message_id: "old", action: "handoff" }, { source_message_id: "new", action: "reply" }];
  expect(engagementDisplay("new", decisions, "old")).toMatchObject({ current: decisions[1], advisoryCurrent: false, pending: false });
});

it("marks a new inbound with no decision as pending and makes the old advisory historical", () => {
  expect(engagementDisplay("new", [{ source_message_id: "old", action: "reply" }], "old")).toMatchObject({ current: undefined, advisoryCurrent: false, pending: true });
});
