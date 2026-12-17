import { Badge, string, type Row } from "./feature-core";

const lines = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

export function AiResult({
  result,
  executed = false,
}: {
  result: Row;
  executed?: boolean;
}) {
  const draft =
    typeof result.draftText === "string"
      ? result.draftText
      : typeof result.text === "string"
        ? result.text
        : null;
  const items = Array.isArray(result.items)
    ? result.items.filter(
        (item): item is Row =>
          !!item && typeof item === "object" && !Array.isArray(item),
      )
    : [];
  return (
    <div className="ai-result">
      <strong>
        {executed
          ? "Recorded engagement decision"
          : "Advisory suggestion · human review required"}
      </strong>
      {draft && (
        <section>
          <h4>Draft reply</h4>
          <p>{draft}</p>
        </section>
      )}
      {typeof result.intent === "string" && (
        <p>
          Customer intent: <Badge>{result.intent}</Badge>
        </p>
      )}
      {typeof result.confidence === "number" &&
        Number.isFinite(result.confidence) && (
          <p>Confidence: {Math.round(result.confidence * 100)}%</p>
        )}
      {typeof result.summary === "string" && (
        <section>
          <h4>Conversation summary</h4>
          <p>{result.summary}</p>
        </section>
      )}
      {typeof result.rationale === "string" && (
        <p>Reason: {result.rationale}</p>
      )}
      {typeof result.purchaseIntent === "string" && (
        <p>Suggested purchase intent: {result.purchaseIntent}</p>
      )}
      {typeof result.suggestedStatus === "string" && (
        <p>Suggested lead stage: {result.suggestedStatus}</p>
      )}
      {typeof result.action === "string" && (
        <p>
          Next action: <Badge>{result.action}</Badge>
        </p>
      )}
      {lines(result.keyPoints).length > 0 && (
        <section>
          <h4>Key points</h4>
          <ul>
            {lines(result.keyPoints).map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ul>
        </section>
      )}
      {lines(result.openQuestions).length > 0 && (
        <section>
          <h4>Open questions</h4>
          <ul>
            {lines(result.openQuestions).map((point, i) => (
              <li key={i}>{point}</li>
            ))}
          </ul>
        </section>
      )}
      {items.length > 0 && (
        <section>
          <h4>Extracted customer information</h4>
          <ul>
            {items.map((item, i) => (
              <li key={i}>
                <Badge>{string(item.kind)}</Badge> {string(item.subject)}:{" "}
                {string(item.value)}{" "}
                {typeof item.polarity === "string" && `(${item.polarity})`}
              </li>
            ))}
          </ul>
        </section>
      )}
      {lines(result.reason_codes).length > 0 && (
        <p>Decision reasons: {lines(result.reason_codes).join(", ")}</p>
      )}
      {lines(result.evidenceMessageIds).length > 0 && (
        <p>
          Source messages: {lines(result.evidenceMessageIds).length} referenced
        </p>
      )}
      {lines(result.citationIds).length > 0 && (
        <p>
          Knowledge citations: {lines(result.citationIds).length} referenced
        </p>
      )}
    </div>
  );
}
