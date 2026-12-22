import { createPortal } from "react-dom";
import { LeadActivity } from "./lead-activity";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { apiRequest } from "./api";
import { useAuth } from "./auth";
import {
  useApi,
  useAction,
  useList,
  useRecord,
  Heading,
  State,
  Pager,
  Select,
  Field,
  Badge,
  Notice,
  Confirm,
  date,
  string,
  uuid,
  type Row,
} from "./feature-core";
import { useMutation } from "@tanstack/react-query";
import { futureLocalDate, nextLeadStatuses } from "./feature-rules";
import { AiResult } from "./ai-result";
import { EntitySelector } from "./entity-selector";

type Lead = Row & {
  id: string;
  customer_id: string;
  status: string;
  purchase_intent: string;
  assigned_to: string | null;
  version: number;
  customer_name?: string | null;
  assigned_name?: string | null;
  source_message_id?: string | null;
  engagement_decision_id?: string | null;
};
type FollowUp = Row & {
  id: string;
  customer_id: string;
  lead_id: string | null;
  status: string;
  due_at: string;
  reason: string;
  version: number;
  customer_name?: string | null;
  assigned_name?: string | null;
  finished_at?: string | null;
};
export function LeadsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [intent, setIntent] = useState("");
  const [assigned, setAssigned] = useState("");
  const [customer, setCustomer] = useState("");
  const [newCustomer, setNewCustomer] = useState("");
  const [newIntent, setNewIntent] = useState("unknown");
  const [createOpen, setCreateOpen] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLFormElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!createOpen) return;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      createButton.current?.focus();
    };
  }, [createOpen]);
  const list = useList<Lead>("/leads", {
    page,
    pageSize: 25,
    ...(status && { status }),
    ...(intent && { intent }),
    ...((uuid.test(assigned) || assigned === "unassigned") && {
      assignedTo: assigned,
    }),
    ...(uuid.test(customer) && { customerId: customer }),
  });
  const action = useAction(["/leads", "/customers", "/follow-ups"]);
  const create = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await action.mutateAsync({
        method: "POST",
        path: "/leads",
        body: { customerId: newCustomer, purchaseIntent: newIntent },
      });
      setCreateOpen(false);
      setNewCustomer("");
      setNewIntent("unknown");
    } catch {
      // The form and its values remain available with the mutation error.
    }
  };
  const onDialogKey = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      if ((event.target as HTMLElement).closest(".entity-selector-menu"))
        return;
      event.preventDefault();
      setCreateOpen(false);
    }
    if (event.key !== "Tab" || !dialog.current) return;
    const focusable = Array.from(
      dialog.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };
  return (
    <>
      <Heading
        title="Leads"
        description="Track purchase intent and confirmed lifecycle outcomes"
        action={
          <button
            ref={createButton}
            type="button"
            className="button primary"
            onClick={() => setCreateOpen(true)}
          >
            Create lead
          </button>
        }
      />
      <div className="filter-row inbox-filters leads-filters">
        <Select
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ...["new", "contacted", "qualified", "converted", "lost"].map(
              (v) => [v, v] as [string, string],
            ),
          ]}
        />
        <Select
          label="Intent"
          value={intent}
          onChange={(v) => {
            setIntent(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ...["unknown", "low", "medium", "high"].map(
              (v) => [v, v] as [string, string],
            ),
          ]}
        />
        <EntitySelector
          kind="staff"
          label="Assigned staff"
          value={assigned}
          onChange={setAssigned}
          optional
          popover
        />
        <EntitySelector
          kind="customer"
          label="Customer"
          value={customer}
          onChange={setCustomer}
          optional
          popover
        />
      </div>
      <section className="panel">
        <State query={list}>
          {list.data?.items.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Lead</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th>Intent</th>
                    <th>Assigned</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <Link to={`/leads/${l.id}`}>{l.id.slice(0, 8)}</Link>
                      </td>
                      <td>
                        <Link to={`/customers/${l.customer_id}`}>
                          {l.customer_name || "Customer name unavailable"}
                        </Link>
                      </td>
                      <td>
                        <Badge>{l.status}</Badge>
                      </td>
                      <td>{l.purchase_intent}</td>
                      <td>
                        {l.assigned_to
                          ? l.assigned_name || "Staff name unavailable"
                          : "Unassigned"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No leads match these filters.</p>
          )}
        </State>
        <Pager
          page={page}
          total={list.data?.total || 0}
          pageSize={25}
          onPage={setPage}
        />
      </section>
      {createOpen &&
        createPortal(
          <div
            className="dialog-backdrop leads-dialog-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setCreateOpen(false);
            }}
          >
            <form
              ref={dialog}
              className="panel feature-form leads-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-lead-title"
              onKeyDown={onDialogKey}
              onSubmit={create}
            >
              <div className="leads-dialog-head">
                <h2 id="create-lead-title">Create lead</h2>
                <button
                  ref={closeButton}
                  type="button"
                  className="button"
                  aria-label="Close create lead"
                  onClick={() => setCreateOpen(false)}
                >
                  ×
                </button>
              </div>
              <EntitySelector
                kind="customer"
                label="Customer for new lead"
                value={newCustomer}
                onChange={setNewCustomer}
                popover
              />
              <Select
                label="Purchase intent"
                value={newIntent}
                onChange={setNewIntent}
                options={[
                  ["unknown", "Unknown"],
                  ["low", "Low"],
                  ["medium", "Medium"],
                  ["high", "High"],
                ]}
              />
              <div className="head-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="button primary"
                  disabled={action.isPending || !uuid.test(newCustomer)}
                >
                  Create lead
                </button>
              </div>
              <Notice action={action} />
            </form>
          </div>,
          document.body,
        )}
    </>
  );
}
export function LeadPage() {
  const { id } = useParams();
  const { staff } = useAuth();
  const detail = useRecord<Lead>(`/leads/${id}`);
  const evidence = useRecord<{
    activities: Row[];
    sources: Row[];
    decisions: Row[];
  }>(`/leads/${id}/evidence`);
  const activity = useList<Row>(`/leads/${id}/activities`, {
    page: 1,
    pageSize: 25,
  });
  const followUps = useList<FollowUp>("/follow-ups", {
    page: 1,
    pageSize: 25,
    leadId: id || "",
  });
  const [status, setStatus] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [intent, setIntent] = useState("");
  const [assignee, setAssignee] = useState("");
  const [note, setNote] = useState("");
  const action = useAction([
    `/leads/${id}`,
    "/leads",
    `/leads/${id}/activities`,
    "/follow-ups",
    `/customers/${detail.data?.customer_id}`,
  ]);
  const token = useApi();
  const ai = useMutation({
    mutationFn: () =>
      apiRequest<Row>("POST", `/ai/leads/${id}/qualification`, token, {}),
    retry: false,
  });
  const update = (
    suffix: string,
    body: Row,
    method: "PATCH" | "POST" = "PATCH",
  ) => {
    if (detail.data && !action.isPending)
      action.mutate({
        method,
        path: `/leads/${id}/${suffix}`,
        body: { expectedVersion: detail.data.version, ...body },
      });
  };
  const terminal = ["converted", "lost"].includes(detail.data?.status || "");
  const allowed = nextLeadStatuses(detail.data?.status || "");
  return (
    <>
      <Heading
        title="Lead detail"
        action={
          <Link className="button" to="/leads">
            All leads
          </Link>
        }
      />
      <State query={detail}>
        <div className="feature-grid">
          <section className="panel">
            <h2>Lifecycle</h2>
            <p>
              Status: <Badge>{string(detail.data?.status)}</Badge> · Intent:{" "}
              {string(detail.data?.purchase_intent)}
            </p>
            <p>
              Customer:{" "}
              <Link to={`/customers/${detail.data?.customer_id}`}>
                {detail.data?.customer_name || "Customer name unavailable"}
              </Link>
              {" · "}
              <Link to={`/inbox?customerId=${detail.data?.customer_id}`}>
                Conversations
              </Link>
            </p>
            <p>
              Assigned:{" "}
              {detail.data?.assigned_to
                ? detail.data.assigned_name || "Staff name unavailable"
                : "Unassigned"}
            </p>
            {!terminal && (
              <>
                <Select
                  label="Next stage"
                  value={status}
                  onChange={setStatus}
                  options={[
                    ["", "Choose stage"],
                    ...allowed.map((v) => [v, v] as [string, string]),
                  ]}
                />
                {status === "lost" && (
                  <Field
                    label="Lost reason"
                    value={lostReason}
                    onChange={setLostReason}
                    required
                  />
                )}
                <button
                  className="button"
                  disabled={
                    action.isPending ||
                    !status ||
                    (status === "lost" && !lostReason.trim())
                  }
                  onClick={() =>
                    update("status", {
                      status,
                      ...(status === "lost" ? { lostReason } : {}),
                    })
                  }
                >
                  Change stage
                </button>
                <Select
                  label="Purchase intent"
                  value={intent}
                  onChange={setIntent}
                  options={[
                    ["", "Choose intent"],
                    ...["unknown", "low", "medium", "high"].map(
                      (v) => [v, v] as [string, string],
                    ),
                  ]}
                />
                <button
                  className="button"
                  disabled={action.isPending || !intent}
                  onClick={() => update("intent", { purchaseIntent: intent })}
                >
                  Update intent
                </button>
                {staff?.role === "admin" && (
                  <>
                    <EntitySelector
                      kind="staff"
                      label="Assignee"
                      value={assignee}
                      onChange={setAssignee}
                    />
                    <button
                      className="button"
                      disabled={action.isPending || !uuid.test(assignee)}
                      onClick={() =>
                        update("assignment", { assigneeId: assignee })
                      }
                    >
                      Assign
                    </button>
                  </>
                )}
              </>
            )}
            <Notice action={action} />
          </section>
          <section className="panel">
            <h2>Purchase evidence</h2>
            <State query={evidence}>
              {evidence.data?.sources.length ? (
                evidence.data.sources.map((source) => (
                  <div
                    key={string(source.id)}
                    id={`purchase-evidence-${string(source.id)}`}
                  >
                    <p>
                      Customer message ? {date(source.created_at)}:{" "}
                      {string(source.body)}
                    </p>
                    {typeof source.conversation_id === "string" && (
                      <Link to={`/inbox/${source.conversation_id}`}>
                        Open conversation
                      </Link>
                    )}
                  </div>
                ))
              ) : (
                <p>Source message evidence unavailable.</p>
              )}
              {evidence.data?.decisions.map((decision) => (
                <p key={string(decision.id)}>
                  Engagement decision: {string(decision.action)} ?{" "}
                  {string(decision.status)} ? {date(decision.created_at)} ?
                  Reasons:{" "}
                  {Array.isArray(decision.reason_codes)
                    ? decision.reason_codes.join(", ")
                    : "unavailable"}
                </p>
              ))}
            </State>
            <h2>Notes and activity</h2>
            {!terminal && (
              <div className="feature-form">
                <label className="field">
                  Note
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <button
                  className="button"
                  disabled={action.isPending || !note.trim()}
                  onClick={() => update("notes", { note: note.trim() }, "POST")}
                >
                  Add note
                </button>
              </div>
            )}
            <State query={activity}>
              {activity.data?.items.map((a) => (
                <LeadActivity key={string(a.id)} activity={a} />
              ))}
            </State>
          </section>
          <section className="panel">
            <h2>AI qualification</h2>
            <p>Advisory only. Staff must confirm any change.</p>
            <button
              className="button"
              disabled={ai.isPending}
              onClick={() => ai.mutate()}
            >
              Generate suggestion
            </button>
            {ai.isError && <p className="alert">{ai.error.message}</p>}
            {ai.data && <AiResult result={ai.data} />}
          </section>
          <section className="panel">
            <h2>Follow-ups</h2>
            <Link
              className="button"
              to={`/follow-ups?customerId=${detail.data?.customer_id}&leadId=${id}`}
            >
              Schedule follow-up
            </Link>
            <State query={followUps}>
              {followUps.data?.items.map((f) => (
                <p key={f.id}>
                  {date(f.due_at)} · <Badge>{f.status}</Badge> · {f.reason}
                </p>
              ))}
            </State>
          </section>
        </div>
      </State>
    </>
  );
}
export function FollowUpsPage() {
  const [url, setUrl] = useSearchParams();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [due, setDue] = useState("");
  const [assigned, setAssigned] = useState("");
  const [customer, setCustomer] = useState(url.get("customerId") || "");
  const [lead, setLead] = useState(url.get("leadId") || "");
  const [formCustomer, setFormCustomer] = useState(url.get("customerId") || "");
  const [formLead, setFormLead] = useState(url.get("leadId") || "");
  const [createOpen, setCreateOpen] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLFormElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [reason, setReason] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [reschedule, setReschedule] = useState<Record<string, string>>({});
  const [rescheduleOpen, setRescheduleOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!createOpen) return;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      createButton.current?.focus();
    };
  }, [createOpen]);
  const list = useList<FollowUp>("/follow-ups", {
    page,
    pageSize: 25,
    ...(status && { status }),
    ...(due &&
      Number.isFinite(Date.parse(due)) && {
        dueBefore: new Date(due).toISOString(),
      }),
    ...((uuid.test(assigned) || assigned === "unassigned") && {
      assignedTo: assigned,
    }),
    ...(customer && uuid.test(customer) && { customerId: customer }),
    ...(lead && uuid.test(lead) && { leadId: lead }),
  });
  const action = useAction([
    "/follow-ups",
    "/leads",
    ...(customer ? [`/customers/${customer}`] : []),
  ]);
  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (action.isPending || !futureLocalDate(dueAt)) return;
    try {
      await action.mutateAsync({
        method: "POST",
        path: "/follow-ups",
        body: {
          customerId: formCustomer,
          ...(formLead && { leadId: formLead }),
          reason: reason.trim(),
          dueAt: new Date(dueAt).toISOString(),
        },
      });
      setCreateOpen(false);
      setReason("");
      setDueAt("");
    } catch {
      // Keep the entered values and mutation error visible in the dialog.
    }
  };
  const onDialogKey = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      if ((event.target as HTMLElement).closest(".entity-selector-menu"))
        return;
      event.preventDefault();
      setCreateOpen(false);
    }
    if (event.key !== "Tab" || !dialog.current) return;
    const focusable = Array.from(
      dialog.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };
  const mutate = (
    f: FollowUp,
    suffix: string,
    method: "PATCH" | "POST",
    extra: Row = {},
  ) =>
    action.mutate({
      method,
      path: `/follow-ups/${f.id}/${suffix}`,
      body: { expectedVersion: f.version, ...extra },
    });
  return (
    <>
      <Heading
        title="Follow-ups"
        description="Manual tasks and scheduled engagement evidence"
        action={
          <button
            ref={createButton}
            type="button"
            className="button primary"
            onClick={() => setCreateOpen(true)}
          >
            Schedule follow-up
          </button>
        }
      />
      <div className="filter-row inbox-filters follow-ups-filters">
        <Select
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ...["scheduled", "completed", "cancelled", "skipped"].map(
              (v) => [v, v] as [string, string],
            ),
          ]}
        />
        <Field
          label="Due before"
          value={due}
          onChange={setDue}
          type="datetime-local"
        />
        <EntitySelector
          kind="customer"
          label="Customer filter"
          value={customer}
          onChange={(v) => {
            setCustomer(v);
            setLead("");
            setUrl({
              ...(v && { customerId: v }),
            });
          }}
          optional
          popover
        />
        <EntitySelector
          kind="lead"
          label="Lead filter"
          value={lead}
          onChange={setLead}
          customerId={customer}
          optional
          popover
        />
        <EntitySelector
          kind="staff"
          label="Assignee filter"
          value={assigned}
          onChange={setAssigned}
          optional
          popover
        />
      </div>
      <section className="panel">
        <State query={list}>
          {list.data?.items.length ? (
            list.data.items.map((f) => (
              <article
                className={`follow-up-card ${f.status !== "scheduled" ? "is-finished" : ""}`}
                key={f.id}
              >
                <div className="follow-up-card-head">
                  <div>
                    <h2>{followUpReason(f.reason)}</h2>
                    <p>
                      <Link to={`/customers/${f.customer_id}`}>
                        {f.customer_name || "Customer name unavailable"}
                      </Link>{" "}
                      <span aria-hidden="true">?</span>{" "}
                      {f.assigned_to
                        ? `Assigned to ${f.assigned_name || "staff member"}`
                        : "Unassigned"}
                    </p>
                  </div>
                  <div className="follow-up-badges">
                    <Badge>
                      {f.reason === "ENGAGEMENT_FOLLOW_UP"
                        ? "Automated"
                        : "Manual"}
                    </Badge>
                    <Badge>{f.status}</Badge>
                  </div>
                </div>
                <div className="follow-up-links" aria-label="Related records">
                  <Link to={`/customers/${f.customer_id}`}>Customer</Link>
                  <Link to={`/inbox?customerId=${f.customer_id}`}>
                    Conversation
                  </Link>
                  {f.lead_id ? (
                    <Link to={`/leads/${f.lead_id}`}>Lead</Link>
                  ) : (
                    <span>No linked lead</span>
                  )}
                </div>
                <FollowUpExecution
                  id={f.id}
                  taskStatus={f.status}
                  finishedAt={f.finished_at}
                  dueAt={f.due_at}
                  automated={f.reason === "ENGAGEMENT_FOLLOW_UP"}
                />
                {f.status === "scheduled" && (
                  <div className="follow-up-actions">
                    {rescheduleOpen === f.id ? (
                      <div className="follow-up-reschedule">
                        <Field
                          label="New due time"
                          value={reschedule[f.id] || ""}
                          onChange={(v) =>
                            setReschedule({ ...reschedule, [f.id]: v })
                          }
                          type="datetime-local"
                        />
                        <button
                          className="button"
                          disabled={
                            action.isPending ||
                            !reschedule[f.id] ||
                            new Date(reschedule[f.id]).getTime() <= Date.now()
                          }
                          onClick={() =>
                            mutate(f, "schedule", "PATCH", {
                              dueAt: new Date(reschedule[f.id]).toISOString(),
                            })
                          }
                        >
                          Save time
                        </button>
                        <button
                          className="button"
                          type="button"
                          onClick={() => setRescheduleOpen(null)}
                        >
                          Close
                        </button>
                      </div>
                    ) : (
                      <button
                        className="button"
                        type="button"
                        onClick={() => setRescheduleOpen(f.id)}
                      >
                        Reschedule
                      </button>
                    )}
                    <Confirm
                      label="Cancel task"
                      disabled={action.isPending}
                      onConfirm={() => mutate(f, "cancel", "POST")}
                    />
                    <Confirm
                      label="Complete task"
                      disabled={action.isPending}
                      onConfirm={() => mutate(f, "complete", "POST")}
                    />
                  </div>
                )}
              </article>
            ))
          ) : (
            <p>No follow-ups match these filters.</p>
          )}
        </State>
        <Pager
          page={page}
          total={list.data?.total || 0}
          pageSize={25}
          onPage={setPage}
        />
        <Notice action={action} />
      </section>
      {createOpen &&
        createPortal(
          <div
            className="dialog-backdrop leads-dialog-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setCreateOpen(false);
            }}
          >
            <form
              ref={dialog}
              className="panel feature-form leads-dialog follow-ups-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="schedule-follow-up-title"
              onKeyDown={onDialogKey}
              onSubmit={create}
            >
              <div className="leads-dialog-head">
                <h2 id="schedule-follow-up-title">Schedule manual follow-up</h2>
                <button
                  ref={closeButton}
                  type="button"
                  className="button"
                  aria-label="Close schedule follow-up"
                  onClick={() => setCreateOpen(false)}
                >
                  ×
                </button>
              </div>
              <EntitySelector
                kind="customer"
                label="Customer for task"
                value={formCustomer}
                onChange={(v) => {
                  setFormCustomer(v);
                  setFormLead("");
                }}
                popover
              />
              <EntitySelector
                kind="lead"
                label="Related lead"
                value={formLead}
                onChange={setFormLead}
                customerId={formCustomer}
                optional
                popover
              />
              <Field
                label="Reason"
                value={reason}
                onChange={setReason}
                required
              />
              <Field
                label={`Due at (${Intl.DateTimeFormat().resolvedOptions().timeZone})`}
                value={dueAt}
                onChange={setDueAt}
                type="datetime-local"
                required
              />
              <p>
                Completing a task does not mean a WhatsApp message was
                delivered.
              </p>
              <div className="head-actions">
                <button
                  type="button"
                  className="button"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </button>
                <button
                  className="button primary"
                  disabled={
                    action.isPending ||
                    !uuid.test(formCustomer) ||
                    (!!formLead && !uuid.test(formLead)) ||
                    !reason.trim() ||
                    !dueAt ||
                    !futureLocalDate(dueAt)
                  }
                >
                  Schedule follow-up
                </button>
              </div>
              <Notice action={action} />
            </form>
          </div>,
          document.body,
        )}
    </>
  );
}

function followUpReason(reason: string) {
  return reason === "ENGAGEMENT_FOLLOW_UP"
    ? "Customer requested follow-up"
    : reason.replace(/_/g, " ");
}

function deliveryLabel(messages: Row[], jobs: Row[]) {
  if (messages.some((m) => m.read_at)) return "Read";
  if (messages.some((m) => m.delivered_at)) return "Delivered";
  if (messages.some((m) => m.failed_at || m.status === "failed"))
    return "Failed";
  if (messages.some((m) => m.sent_at)) return "Sent; delivery unconfirmed";
  if (messages.length) return "Delivery unconfirmed";
  if (jobs.some((j) => j.status === "queued")) return "Not sent yet";
  return "Evidence unavailable";
}

export function FollowUpExecution({
  id,
  taskStatus,
  finishedAt,
  dueAt,
  automated = false,
}: {
  id: string;
  taskStatus: string;
  finishedAt?: string | null;
  dueAt?: string;
  automated?: boolean;
}) {
  const execution = useRecord<{ jobs: Row[]; messages: Row[] }>(
    `/follow-ups/${id}/execution`,
  );
  const jobs = execution.data?.jobs || [];
  const messages = execution.data?.messages || [];
  const nextJob = jobs.find((job) => job.status === "queued");
  const deferred =
    nextJob &&
    typeof nextJob.last_error_code === "string" &&
    /COOLDOWN|DEFER|WINDOW|SCHEDULE/i.test(nextJob.last_error_code);
  return (
    <div className="follow-up-execution">
      <div className="follow-up-times">
        <div>
          <span>Original due time</span>
          <strong>{date(dueAt)}</strong>
          {taskStatus === "scheduled" &&
            dueAt &&
            new Date(dueAt).getTime() < Date.now() && (
              <small>Past original due time</small>
            )}
        </div>
        {(automated || jobs.length > 0) && (
          <div>
            <span>Next execution</span>
            <strong>{nextJob ? date(nextJob.run_at) : "Unavailable"}</strong>
          </div>
        )}
      </div>
      {deferred && (
        <p className="follow-up-deferral">
          <strong>
            Deferred:{" "}
            {String(nextJob.last_error_code).includes("COOLDOWN")
              ? "Communication cooldown"
              : "Policy or timing"}
          </strong>
          <br />
          The queued job is waiting for its next permitted time. The original
          due time may already have passed.
        </p>
      )}
      <div className="follow-up-statuses">
        <div>
          <span>CRM task</span>
          <Badge>{taskStatus}</Badge>
        </div>
        <div>
          <span>Background job</span>
          <Badge>{jobs.length ? string(jobs[0].status) : "Unavailable"}</Badge>
        </div>
        <div>
          <span>Provider submission</span>
          <Badge>
            {messages.length
              ? string(messages[0].submission_outcome || "Unavailable")
              : "Unavailable"}
          </Badge>
        </div>
        <div>
          <span>WhatsApp delivery</span>
          <Badge>{deliveryLabel(messages, jobs)}</Badge>
        </div>
      </div>
      <details className="follow-up-details">
        <summary>Execution details</summary>
        <p>
          CRM task: {taskStatus}
          {finishedAt ? ` - Finished ${date(finishedAt)}` : ""}. Task completion
          does not confirm WhatsApp delivery.
        </p>
        <div className="follow-up-detail-grid">
          <div>
            <h3>Background jobs</h3>
            {jobs.length ? (
              jobs.map((job) => (
                <p key={string(job.id)}>
                  Status: {string(job.status)} - Attempts:{" "}
                  {string(job.attempts)} - Next run: {date(job.run_at)}
                  {job.last_error_code
                    ? ` - Reason: ${string(job.last_error_code)}`
                    : ""}
                  {job.finished_at
                    ? ` - Finished: ${date(job.finished_at)}`
                    : ""}
                </p>
              ))
            ) : (
              <p>Background execution evidence unavailable for this task.</p>
            )}
          </div>
          <div>
            <h3>WhatsApp evidence</h3>
            {messages.length ? (
              messages.map((message) => (
                <p key={string(message.id)}>
                  Message status: {string(message.status)} - Provider
                  submission:{" "}
                  {string(message.submission_outcome || "Unavailable")}
                  {message.provider_accepted_at
                    ? ` - Accepted: ${date(message.provider_accepted_at)}`
                    : ""}
                  {message.sent_at ? ` - Sent: ${date(message.sent_at)}` : ""}
                  {message.delivered_at
                    ? ` - Delivered: ${date(message.delivered_at)}`
                    : ""}
                  {message.read_at ? ` - Read: ${date(message.read_at)}` : ""}
                  {message.failed_at
                    ? ` - Failed: ${date(message.failed_at)}`
                    : ""}
                  {message.failure_code
                    ? ` - Reason: ${string(message.failure_code)}`
                    : ""}
                  {typeof message.conversation_id === "string" && (
                    <>
                      {" "}
                      ?{" "}
                      <Link to={`/inbox/${message.conversation_id}`}>
                        Conversation
                      </Link>
                    </>
                  )}
                </p>
              ))
            ) : (
              <p>
                WhatsApp submission and delivery evidence unavailable for this
                task.
              </p>
            )}
          </div>
        </div>
      </details>
    </div>
  );
}
