export function manualReplyAvailability(input: {
  open: boolean;
  admin: boolean;
  assigned: boolean;
  consent: string | null | undefined;
  latestInboundAt: number | undefined;
  now: number;
}) {
  if (
    !input.latestInboundAt ||
    input.now < input.latestInboundAt ||
    input.now - input.latestInboundAt >= 24 * 60 * 60 * 1000
  )
    return {
      allowed: false,
      reason: "The customer service window is closed or unverified.",
    };
  if (input.consent !== "granted")
    return { allowed: false, reason: "Customer consent is not granted." };
  if (!input.open)
    return { allowed: false, reason: "Open the conversation before replying." };
  if (!input.admin && !input.assigned)
    return { allowed: false, reason: "Assignment is required for agents." };
  return { allowed: true, reason: "Review text and policy before sending." };
}
export function nextLeadStatuses(status: string) {
  if (status === "new") return ["contacted", "lost"];
  if (status === "contacted") return ["qualified", "lost"];
  if (status === "qualified") return ["converted", "lost"];
  return [];
}
export function futureLocalDate(value: string, now = Date.now()) {
  const date = new Date(value);
  return (
    value.trim() !== "" &&
    Number.isFinite(date.getTime()) &&
    date.getTime() > now
  );
}
export function localDateTimeMinimum(now = new Date()) {
  const future = new Date(now.getTime() + 60_000);
  const local = new Date(
    future.getTime() - future.getTimezoneOffset() * 60_000,
  );
  return local.toISOString().slice(0, 16);
}
export function consentEvidenceValid(
  decision: string,
  source: string,
  evidence: string,
  role: string,
) {
  return (
    ["granted", "revoked"].includes(decision) &&
    (decision !== "granted" || role === "admin") &&
    ["web_form", "in_person", "customer_request", "other"].includes(source) &&
    evidence.trim().length > 0 &&
    evidence.trim().length <= 300
  );
}
export function templateMappingComplete(
  template:
    | {
        approval_status: string;
        category: string;
        components: Array<{ type?: unknown; text?: unknown }>;
      }
    | undefined,
  map: Record<string, string>,
) {
  if (
    !template ||
    template.approval_status.toLowerCase() !== "approved" ||
    template.category.toLowerCase() !== "marketing"
  )
    return false;
  const body = template.components.find(
    (c) => String(c.type).toUpperCase() === "BODY",
  );
  const placeholders = [
    ...new Set(
      String(body?.text || "")
        .match(/{{\s*[1-9][0-9]*\s*}}/g)
        ?.map((s) => s.replace(/[^0-9]/g, "")) || [],
    ),
  ];
  return placeholders.every((key) =>
    [
      "display_name",
      "phone_e164",
      "current_interest",
      "current_requirement",
    ].includes(map[key]),
  );
}
export function messageStatusLabel(status: string, submissionOutcome?: string) {
  return submissionOutcome === "uncertain" || status === "uncertain"
    ? "Uncertain — verify before retry"
    : status;
}
