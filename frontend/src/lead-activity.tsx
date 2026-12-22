import { Link } from "react-router-dom";
import { date, type Row } from "./feature-core";

export function LeadActivity({ activity: a }: { activity: Row }) {
  const d =
    a.details && typeof a.details === "object" && !Array.isArray(a.details)
      ? (a.details as Row)
      : {};
  const value = (v: unknown) =>
    typeof v === "string" && v.length <= 100 ? v : "unavailable";
  const labels: Record<string, string> = {
    note: "Note",
    status_change: "Stage changed",
    intent_change: "Purchase intent changed",
    assignment: "Assignment changed",
    system_evidence: "Purchase evidence recorded",
    follow_up: "Follow-up updated",
  };
  const type = typeof a.activity_type === "string" ? a.activity_type : "";
  const source =
    typeof d.source_message_id === "string" &&
    /^[0-9a-f-]{36}$/i.test(d.source_message_id)
      ? d.source_message_id
      : null;
  return (
    <div>
      <p>
        {labels[type] || "Activity recorded"} · {date(a.occurred_at)}
        {["status_change", "intent_change"].includes(type) && (
          <>
            {" "}
            · {value(d.from)} → {value(d.to)}
          </>
        )}
        {type === "follow_up" && (
          <>
            {" "}
            · {value(d.action)}
            {typeof d.dueAt === "string" && <> · {date(d.dueAt)}</>}
          </>
        )}
      </p>
      {typeof a.notes === "string" && a.notes && <p>{a.notes}</p>}
      {source && (
        <Link to={`#purchase-evidence-${source}`}>View source message</Link>
      )}
    </div>
  );
}
