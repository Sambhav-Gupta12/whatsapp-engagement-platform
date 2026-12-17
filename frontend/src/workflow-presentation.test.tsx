import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AiResult } from "./ai-result";
import { TemplatePreview } from "./template-preview";

describe("business results", () => {
  it("renders available AI evidence and tolerates malformed optional fields", () => {
    const html = renderToStaticMarkup(
      <AiResult
        result={{
          intent: "purchase",
          confidence: 0.82,
          rationale: "Asked for a quote",
          items: [null, { kind: "budget", subject: "Monthly", value: "5000" }],
          keyPoints: {},
        }}
      />,
    );
    expect(html).toContain("purchase");
    expect(html).toContain("82%");
    expect(html).toContain("Monthly");
    expect(html).not.toContain("undefined");
  });
  it("shows template text and warns about unsupported components", () => {
    const html = renderToStaticMarkup(
      <TemplatePreview
        name="Offer"
        language="en"
        category="MARKETING"
        approval="APPROVED"
        components={[
          { type: "BODY", text: "Hello {{1}}" },
          { type: "CAROUSEL" },
        ]}
      />,
    );
    expect(html).toContain("Hello {{1}}");
    expect(html).toContain("CAROUSEL component cannot be previewed");
  });
});
