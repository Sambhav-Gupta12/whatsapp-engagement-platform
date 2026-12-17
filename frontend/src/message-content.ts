export type HistoryMessageContent = {
  body?: unknown;
  rendered_content?: unknown;
  message_type?: unknown;
  template_snapshot?: unknown;
};

function content(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value))
    return value.map(content).filter(Boolean).join("\n");
  if (value && typeof value === "object") {
    const item = value as Record<string, unknown>;
    if (typeof item.text === "string") return item.text.trim();
    if (Array.isArray(item.buttons))
      return item.buttons.map(content).filter(Boolean).join(" · ");
  }
  return "";
}

export function messageContent(message: HistoryMessageContent): string {
  const snapshot =
    message.template_snapshot &&
    typeof message.template_snapshot === "object" &&
    !Array.isArray(message.template_snapshot)
      ? (message.template_snapshot as Record<string, unknown>)
      : null;
  const rendered =
    content(message.rendered_content) || content(snapshot?.rendered_content);
  const body = content(message.body);
  if (message.message_type === "template")
    return (
      rendered ||
      body ||
      (typeof snapshot?.template_name === "string"
        ? `Template ${snapshot.template_name} · content unavailable`
        : "Template content unavailable")
    );
  return body || rendered || "Content unavailable";
}
