import { useState, type FormEvent } from "react";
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

type Lead = Row & {
  id: string;
  customer_id: string;
  status: string;
  purchase_intent: string;
  assigned_to: string | null;
  version: number;
};
type FollowUp = Row & {
  id: string;
  customer_id: string;
  lead_id: string | null;
  status: string;
  due_at: string;
  reason: string;
  version: number;
};
export function LeadsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [intent, setIntent] = useState("");
  const [assigned, setAssigned] = useState("");
  const [customer, setCustomer] = useState("");
  const [newCustomer, setNewCustomer] = useState("");
  const [newIntent, setNewIntent] = useState("unknown");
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
  const action = useAction(["/leads"]);
  const create = (e: FormEvent) => {
    e.preventDefault();
    action.mutate({
      method: "POST",
      path: "/leads",
      body: { customerId: newCustomer, purchaseIntent: newIntent },
    });
  };
  return (
    <>
      <Heading
        title="Leads"
        description="Track purchase intent and confirmed lifecycle outcomes"
      />
      <div className="filter-row">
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
        <Field
          label="Assigned staff ID"
          value={assigned}
          onChange={setAssigned}
        />
        <Field label="Customer ID" value={customer} onChange={setCustomer} />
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
                          {l.customer_id}
                        </Link>
                      </td>
                      <td>
                        <Badge>{l.status}</Badge>
                      </td>
                      <td>{l.purchase_intent}</td>
                      <td>{l.assigned_to || "Unassigned"}</td>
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
      <form className="panel feature-form" onSubmit={create}>
        <h2>Create lead</h2>
        <Field
          label="Customer UUID"
          value={newCustomer}
          onChange={setNewCustomer}
          required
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
        <button
          className="button primary"
          disabled={action.isPending || !uuid.test(newCustomer)}
        >
          Create lead
        </button>
        <Notice action={action} />
      </form>
    </>
  );
}
export function LeadPage() {
  const { id } = useParams();
  const { staff } = useAuth();
  const detail = useRecord<Lead>(`/leads/${id}`);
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
                {string(detail.data?.customer_id)}
              </Link>
              {" · "}
              <Link to={`/inbox?customerId=${detail.data?.customer_id}`}>
                Conversations
              </Link>
            </p>
            <p>Assigned: {string(detail.data?.assigned_to)}</p>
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
                    <Field
                      label="Assignee UUID"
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
                <p key={string(a.id)}>
                  {string(a.activity_type)} · {date(a.created_at)} ·{" "}
                  {string(a.note || a.details)}
                </p>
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
            {ai.data && (
              <pre className="result-json">
                {JSON.stringify(ai.data, null, 2)}
              </pre>
            )}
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
  const [reason, setReason] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [reschedule, setReschedule] = useState<Record<string, string>>({});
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
  const action = useAction(["/follow-ups"]);
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (action.isPending || !futureLocalDate(dueAt)) return;
    action.mutate({
      method: "POST",
      path: "/follow-ups",
      body: {
        customerId: customer,
        ...(lead && { leadId: lead }),
        reason: reason.trim(),
        dueAt: new Date(dueAt).toISOString(),
      },
    });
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
      />
      <div className="filter-row">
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
        <Field
          label="Customer UUID"
          value={customer}
          onChange={(v) => {
            setCustomer(v);
            setUrl({
              ...(v && { customerId: v }),
              ...(lead && { leadId: lead }),
            });
          }}
        />
        <Field label="Lead UUID" value={lead} onChange={setLead} />
        <Field label="Assignee UUID" value={assigned} onChange={setAssigned} />
      </div>
      <section className="panel">
        <State query={list}>
          {list.data?.items.length ? (
            list.data.items.map((f) => (
              <div className="list-row" key={f.id}>
                <div className="section-heading">
                  <div>
                    <strong>{f.reason}</strong>
                    <p>
                      {date(f.due_at)} · <Badge>{f.status}</Badge>{" "}
                      {f.status === "scheduled" &&
                      new Date(f.due_at).getTime() < Date.now()
                        ? "· Overdue"
                        : ""}
                    </p>
                    <p>
                      <Link to={`/customers/${f.customer_id}`}>Customer</Link>
                      {" · "}
                      <Link to={`/inbox?customerId=${f.customer_id}`}>
                        Conversation
                      </Link>{" "}
                      {f.lead_id && (
                        <>
                          · <Link to={`/leads/${f.lead_id}`}>Lead</Link>
                        </>
                      )}
                    </p>
                  </div>
                  {f.status === "scheduled" && (
                    <div className="head-actions">
                      <Confirm
                        label="Complete task"
                        disabled={action.isPending}
                        onConfirm={() => mutate(f, "complete", "POST")}
                      />
                      <Confirm
                        label="Cancel task"
                        disabled={action.isPending}
                        onConfirm={() => mutate(f, "cancel", "POST")}
                      />
                    </div>
                  )}
                </div>
                {f.status === "scheduled" && (
                  <div className="form-inline">
                    <Field
                      label="Reschedule"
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
                  </div>
                )}
              </div>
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
      <form className="panel feature-form" onSubmit={create}>
        <h2>Schedule manual follow-up</h2>
        <Field
          label="Customer UUID"
          value={customer}
          onChange={setCustomer}
          required
        />
        <Field label="Lead UUID (optional)" value={lead} onChange={setLead} />
        <Field label="Reason" value={reason} onChange={setReason} required />
        <Field
          label="Due at"
          value={dueAt}
          onChange={setDueAt}
          type="datetime-local"
          required
        />
        <p>Completing a task does not mean a WhatsApp message was delivered.</p>
        <button
          className="button primary"
          disabled={
            action.isPending ||
            !uuid.test(customer) ||
            (!!lead && !uuid.test(lead)) ||
            !reason.trim() ||
            !dueAt ||
            !futureLocalDate(dueAt)
          }
        >
          Schedule follow-up
        </button>
      </form>
    </>
  );
}
