import { useEvidenceScope } from "./evidence-scope";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { z } from "zod";
import {
  useAction,
  useList,
  useRecord,
  Notice,
  State,
  Pager,
  Select,
  Confirm,
  date,
  string,
  type Row,
} from "./feature-core";
import { useAuth } from "./auth";

export const count = (value: unknown) =>
  value == null
    ? "Unavailable"
    : new Intl.NumberFormat("en-IN").format(Number(value));
export const percent = (value: unknown) =>
  value == null ? "Unavailable" : `${Number(value).toFixed(1)}%`;
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const period = (days: number) => {
  const end = new Date(`${today()}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - days);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
};
function Metrics({
  title,
  data,
  labels,
}: {
  title: string;
  data?: Row;
  labels: Array<[string, string, boolean?]>;
}) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      <div className="part3-metrics">
        {labels.map(([key, label, isRate]) => (
          <div key={key} className="metric">
            <small>{label}</small>
            <strong>
              {isRate ? percent(data?.[key]) : count(data?.[key])}
            </strong>
          </div>
        ))}
      </div>
    </section>
  );
}
export function AnalyticsPage() {
  const [days, setDays] = useState(7);
  const { scope, setScope, ready: scopeReady } = useEvidenceScope();
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const filters = { ...period(days), timezone, scope };
  const overview = useRecord<Row>("/analytics/overview", scopeReady, filters);
  const trends = useRecord<{ buckets: Row[] }>(
    "/analytics/trends",
    true,
    filters,
  );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Analytics</h1>
          <p>Period events and current snapshots, scoped to {scope} data.</p>
        </div>
        <div className="head-actions">
          <Select
            label="Reporting period"
            value={String(days)}
            onChange={(v) => setDays(Number(v))}
            options={[
              ["7", "7 days"],
              ["30", "30 days"],
              ["90", "90 days"],
            ]}
          />
          <Select
            label="Scope"
            value={scope}
            onChange={setScope}
            options={[
              ["mock", "Mock / simulated"],
              ["live", "Live"],
            ]}
          />
          <label className="field">
            Reporting timezone
            <input
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            />
          </label>
        </div>
      </div>
      <p className="report-note">
        {filters.start} to {filters.end} (end exclusive) · {timezone} ·{" "}
        {scope === "mock"
          ? "Simulated provider outcomes"
          : "Live evidence only"}
        . Counts below use different event populations and are not a funnel.
      </p>
      <State query={overview}>
        {overview.data && (
          <div className="part3-stack">
            <Metrics
              title="Outreach and dispatch"
              data={overview.data.outreach as Row}
              labels={[
                ["uniqueTargetedCustomers", "Targeted customers"],
                ["reservedMessages", "Reserved messages"],
                ["acceptedMessages", "Provider accepted"],
                ["deliveredMessages", "Delivered evidence"],
                ["readMessages", "Read evidence"],
                ["failedMessages", "Failed outcomes"],
                ["uncertainMessages", "Uncertain outcomes"],
              ]}
            />
            <Metrics
              title="Engagement"
              data={overview.data.engagement as Row}
              labels={[
                ["inboundMessages", "Inbound messages"],
                ["uniqueRespondingCustomers", "Unique inbound responders"],
                [
                  "campaignAttributedRespondingCustomers",
                  "Campaign attributed responders",
                ],
                [
                  "campaignResponseRate",
                  "Recipient cohort response rate",
                  true,
                ],
              ]}
            />
            <Metrics
              title="Leads"
              data={overview.data.crm as Row}
              labels={[
                ["newLeads", "New leads"],
                ["qualifiedTransitions", "Qualified transitions"],
                ["convertedTransitions", "Converted transitions"],
                [
                  "cohortConversionRate",
                  "Created cohort conversion rate",
                  true,
                ],
                ["currentActiveLeads", "Active leads (current)"],
              ]}
            />
            <Metrics
              title="AI automation and handoffs"
              data={overview.data.automation as Row}
              labels={[
                ["processedInboundEnquiries", "Processed inbound enquiries"],
                ["acceptedAutonomousReplies", "Accepted autonomous replies"],
                ["humanReplies", "Human replies"],
                ["handoffs", "Handoffs"],
                ["aiFailures", "Engagement job failures"],
                ["handlingRate", "Processing rate", true],
                ["humanAverageLatencySeconds", "Human latency (seconds)"],
              ]}
            />
            <Metrics
              title="Follow-ups"
              data={overview.data.followUps as Row}
              labels={[
                ["created", "Created"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
                ["overdueCurrent", "Overdue (current)"],
                ["acceptedMessages", "Accepted messages"],
                ["failedMessages", "Failed messages"],
                ["uncertainMessages", "Uncertain messages"],
                ["automatedDispatchAttempts", "Dispatch attempts"],
              ]}
            />
            <section className="panel">
              <h2>Engagement trend</h2>
              <State query={trends}>
                {trends.data?.buckets.length ? (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Local date</th>
                          <th>Campaign accepted</th>
                          <th>Inbound responders</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trends.data.buckets.map((b, i) => (
                          <tr key={i}>
                            <td>{string(b.date)}</td>
                            <td>{count(b.acceptedCampaignMessages)}</td>
                            <td>{count(b.uniqueRespondingCustomers)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>No trend events in this period.</p>
                )}
              </State>
            </section>
          </div>
        )}
      </State>
    </>
  );
}

export const articleSchema = z.object({
  articleKey: z.string().regex(/^[a-z0-9_]{2,80}$/),
  language: z.enum(["en", "hi", "hinglish"]),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10000),
  sourceReference: z.string().trim().min(1).max(500),
});
export function KnowledgePage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [language, setLanguage] = useState("");
  const list = useList<Row>("/knowledge", {
    page,
    pageSize: 25,
    ...(status && { status }),
    ...(language && { language }),
  });
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Knowledge base</h1>
          <p>Only verified articles are eligible for grounded AI context.</p>
        </div>
        <Link className="button primary" to="/knowledge/new">
          Create article
        </Link>
      </div>
      <div className="head-actions">
        <Select
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ["draft", "Draft"],
            ["verified", "Verified"],
            ["archived", "Archived"],
          ]}
        />
        <Select
          label="Language"
          value={language}
          onChange={(v) => {
            setLanguage(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ["en", "English"],
            ["hi", "Hindi"],
            ["hinglish", "Hinglish"],
          ]}
        />
      </div>
      <section className="panel">
        <State query={list}>
          {list.data?.items.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Article</th>
                    <th>Language</th>
                    <th>Status</th>
                    <th>Version</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((a) => (
                    <tr key={string(a.id)}>
                      <td>
                        <Link to={`/knowledge/${a.id}`}>{string(a.title)}</Link>
                        <small>{string(a.article_key)}</small>
                      </td>
                      <td>{string(a.language)}</td>
                      <td>{string(a.status)}</td>
                      <td>{string(a.version)}</td>
                      <td>{date(a.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No articles match these filters.</p>
          )}
        </State>
        <Pager
          page={page}
          total={list.data?.total || 0}
          pageSize={25}
          onPage={setPage}
        />
      </section>
    </>
  );
}
export function KnowledgeEditor() {
  const { id } = useParams();
  const creating = id === undefined;
  const navigate = useNavigate();
  const detail = useRecord<Row>(`/knowledge/${id}`, !creating);
  const action = useAction(["/knowledge", `/knowledge/${id}`]);
  const [form, setForm] = useState({
    articleKey: "",
    language: "en",
    title: "",
    body: "",
    sourceReference: "",
  });
  const [loaded, setLoaded] = useState("");
  const [error, setError] = useState("");
  const a = detail.data;
  if (a && loaded !== String(a.id) + String(a.version)) {
    setForm({
      articleKey: String(a.article_key),
      language: String(a.language),
      title: String(a.title),
      body: String(a.body),
      sourceReference: String(a.source_reference),
    });
    setLoaded(String(a.id) + String(a.version));
  }
  const update = (key: keyof typeof form, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));
  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = articleSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError("");
    try {
      const result = await action.mutateAsync({
        method: creating ? "POST" : "PUT",
        path: creating ? "/knowledge" : `/knowledge/${id}`,
        body: {
          ...parsed.data,
          ...(!creating && { expectedVersion: a?.version }),
        },
      });
      if (creating) navigate(`/knowledge/${result.id}`);
    } catch {
      /* Notice displays API error */
    }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/knowledge">← Knowledge base</Link>
          <h1>{creating ? "Create article" : "Knowledge article"}</h1>
        </div>
      </div>
      {!creating && <State query={detail}>{null}</State>}
      {(creating || a) && (
        <div className="part3-stack">
          <form className="panel part3-form" onSubmit={save}>
            <p>
              Status: {creating ? "draft" : string(a?.status)} · Version:{" "}
              {creating ? "new" : string(a?.version)} · Created:{" "}
              {date(a?.created_at)} · Updated: {date(a?.updated_at)}
            </p>
            <p>
              Editing a verified article returns it to draft and clears
              verification. Draft and archived articles cannot ground AI
              responses.
            </p>
            <p>
              <strong>Source:</strong>{" "}
              {form.sourceReference ||
                "Add a source reference before verification"}{" "}
              · <strong>Verification:</strong>{" "}
              {a?.status === "verified"
                ? "Verified for AI grounding"
                : "Not available for AI grounding"}
            </p>
            <label>
              Article key
              <input
                required
                value={form.articleKey}
                onChange={(e) => update("articleKey", e.target.value)}
                pattern="[a-z0-9_]{2,80}"
                maxLength={80}
              />
            </label>
            <Select
              label="Language"
              value={form.language}
              onChange={(v) => update("language", v)}
              options={[
                ["en", "English"],
                ["hi", "Hindi"],
                ["hinglish", "Hinglish"],
              ]}
            />
            <label>
              Title
              <input
                required
                maxLength={200}
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
              />
            </label>
            <label>
              Content
              <textarea
                required
                maxLength={10000}
                rows={12}
                value={form.body}
                onChange={(e) => update("body", e.target.value)}
              />
            </label>
            <label>
              Source reference
              <input
                required
                maxLength={500}
                value={form.sourceReference}
                onChange={(e) => update("sourceReference", e.target.value)}
              />
            </label>
            {error && (
              <p role="alert" className="alert">
                {error}
              </p>
            )}
            <button
              className="button primary"
              disabled={action.isPending || a?.status === "archived"}
            >
              Save article
            </button>
            <Notice action={action} />
          </form>
          {a && (
            <section className="panel">
              <h2>Verification</h2>
              <p>
                Verification makes this version available to grounded AI
                responses. Archival removes the article from future grounding
                and prevents further edits.
              </p>
              <p>
                Verified by: {string(a.verified_by)} · Verified at:{" "}
                {date(a.verified_at)}
              </p>
              <div className="head-actions">
                {a.status === "draft" && (
                  <Confirm
                    label="Verify article"
                    disabled={action.isPending}
                    onConfirm={() =>
                      action.mutate({
                        method: "POST",
                        path: `/knowledge/${id}/verify`,
                        body: { expectedVersion: a.version },
                      })
                    }
                  />
                )}
                {a.status !== "archived" && (
                  <Confirm
                    label="Archive article"
                    disabled={action.isPending}
                    onConfirm={() =>
                      action.mutate({
                        method: "POST",
                        path: `/knowledge/${id}/archive`,
                        body: { expectedVersion: a.version },
                      })
                    }
                  />
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}

type Job = {
  id: string;
  type: string;
  status: string;
  attempts: number;
  max_attempts: number;
  run_at: string;
  finished_at: string | null;
  lease_expires_at: string | null;
  last_error_code: string | null;
};
type OperationsData = {
  asOf: string;
  counts: Array<{ type: string; status: string; count: number }>;
  jobs: Job[];
  expiredLeases: number;
  deferredJobs: number;
  recurringDue: number;
  lastJobUpdateAt: string | null;
};
export const humanLabel = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
export const errorDescription = (code: string) =>
  ({
    UNCLASSIFIED:
      "The server withheld an unrecognized error code. Review server logs using the job ID.",
    UNCERTAIN:
      "The provider outcome is uncertain. Do not retry without reconciliation evidence.",
  })[code] ||
  "Review the recorded code and related server logs before intervening.";
export function OperationsPage() {
  const [limit, setLimit] = useState(50);
  const [jobStatus, setJobStatus] = useState("");
  const [jobType, setJobType] = useState("");
  const [page, setPage] = useState(1);
  const status = useRecord<OperationsData>("/admin/operations", true, {
    limit,
  });
  const uncertain = useRecord<{ items: Row[] }>("/whatsapp/outcomes/uncertain");
  const jobs = status.data?.jobs || [];
  const filtered = jobs.filter(
    (j) =>
      (!jobStatus || j.status === jobStatus) &&
      (!jobType || j.type === jobType),
  );
  const pageSize = 10;
  const pageJobs = filtered.slice((page - 1) * pageSize, page * pageSize);
  const totals = Object.fromEntries(
    ["queued", "running", "failed", "succeeded", "cancelled"].map((s) => [
      s,
      (status.data?.counts || [])
        .filter((c) => c.status === s)
        .reduce((n, c) => n + c.count, 0),
    ]),
  );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Operations</h1>
          <p>
            Database job status and unresolved provider outcomes. This view does
            not measure worker connectivity.
          </p>
        </div>
        <div className="head-actions">
          <Select
            label="Returned job limit"
            value={String(limit)}
            onChange={(v) => {
              setLimit(Number(v));
              setPage(1);
            }}
            options={[
              ["25", "25"],
              ["50", "50"],
              ["100", "100"],
            ]}
          />
          <button
            className="button"
            onClick={() => {
              void status.refetch();
              void uncertain.refetch();
            }}
          >
            Refresh
          </button>
        </div>
      </div>
      <section className="panel">
        <h2>Job queues</h2>
        <p>
          Queue totals are database counts. The table contains at most {limit}{" "}
          selected queued, running, failed, or cancelled records; its filters
          and pagination apply only to those returned records. Database status
          does not establish worker connectivity.
        </p>
        <State query={status}>
          {status.data && (
            <>
              <div className="part3-metrics">
                {["queued", "running", "failed", "succeeded", "cancelled"].map(
                  (s) => (
                    <div className="metric" key={s}>
                      <small>{humanLabel(s)}</small>
                      <strong>{count(totals[s])}</strong>
                    </div>
                  ),
                )}
                <div className="metric">
                  <small>Expired leases</small>
                  <strong>{count(status.data.expiredLeases)}</strong>
                </div>
                <div className="metric">
                  <small>Deferred jobs</small>
                  <strong>{count(status.data.deferredJobs)}</strong>
                </div>
                <div className="metric">
                  <small>Due recurrences</small>
                  <strong>{count(status.data.recurringDue)}</strong>
                </div>
              </div>
              <p>
                As of {date(status.data.asOf)} · Last job update{" "}
                {date(status.data.lastJobUpdateAt)}
              </p>
              <div className="head-actions">
                <Select
                  label="Job status in returned records"
                  value={jobStatus}
                  onChange={(v) => {
                    setJobStatus(v);
                    setPage(1);
                  }}
                  options={[
                    ["", "All statuses"],
                    ...Array.from(new Set(jobs.map((j) => j.status))).map(
                      (s) => [s, humanLabel(s)] as [string, string],
                    ),
                  ]}
                />
                <Select
                  label="Job type in returned records"
                  value={jobType}
                  onChange={(v) => {
                    setJobType(v);
                    setPage(1);
                  }}
                  options={[
                    ["", "All types"],
                    ...Array.from(new Set(jobs.map((j) => j.type))).map(
                      (t) => [t, humanLabel(t)] as [string, string],
                    ),
                  ]}
                />
              </div>
              {pageJobs.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Job</th>
                        <th>Type</th>
                        <th>Status</th>
                        <th>Attempts</th>
                        <th>Scheduled</th>
                        <th>Completed</th>
                        <th>Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageJobs.map((j) => (
                        <tr key={j.id}>
                          <td>
                            <code>{j.id.slice(0, 8)}</code>
                          </td>
                          <td>{humanLabel(j.type)}</td>
                          <td>
                            <span className={`badge status-${j.status}`}>
                              {humanLabel(j.status)}
                            </span>
                          </td>
                          <td>
                            {j.attempts} / {j.max_attempts}
                          </td>
                          <td>{date(j.run_at)}</td>
                          <td>{date(j.finished_at)}</td>
                          <td>
                            {j.last_error_code ? (
                              <details>
                                <summary>
                                  {humanLabel(j.last_error_code)}
                                </summary>
                                <code>{j.last_error_code}</code>
                                <p>{errorDescription(j.last_error_code)}</p>
                              </details>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No returned jobs match these filters.</p>
              )}
              <Pager
                page={page}
                total={filtered.length}
                pageSize={pageSize}
                onPage={setPage}
              />
              <details>
                <summary>Queue diagnostics</summary>
                <p>
                  Returned jobs: {jobs.length}; last update:{" "}
                  {date(status.data.lastJobUpdateAt)}; expired leases:{" "}
                  {status.data.expiredLeases}.
                </p>
              </details>
            </>
          )}
        </State>
      </section>
      <section className="panel">
        <h2>Uncertain dispatch outcomes</h2>
        <p>
          Never retry an uncertain reservation blindly. Reconcile only after
          checking independent provider evidence.
        </p>
        <State query={uncertain}>
          {uncertain.data?.items.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Message</th>
                    <th>Customer</th>
                    <th>Origin</th>
                    <th>Recorded</th>
                    <th>Reason</th>
                    <th>Reconciliation</th>
                  </tr>
                </thead>
                <tbody>
                  {uncertain.data.items.map((m) => (
                    <tr key={string(m.id)}>
                      <td>
                        <code>{string(m.id).slice(0, 8)}</code>
                      </td>
                      <td>
                        <Link to={`/customers/${string(m.customer_id)}`}>
                          View customer
                        </Link>
                      </td>
                      <td>{humanLabel(string(m.sender_origin))}</td>
                      <td>{date(m.outcome_recorded_at)}</td>
                      <td>
                        {humanLabel(string(m.outcome_reason_code))}
                        <details>
                          <summary>Diagnostic code</summary>
                          <code>{string(m.outcome_reason_code)}</code>
                        </details>
                      </td>
                      <td>
                        <details>
                          <summary>Review evidence</summary>
                          <Reconcile
                            message={m}
                            onDone={() => void uncertain.refetch()}
                          />
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No unresolved uncertain outcomes.</p>
          )}
        </State>
      </section>
    </>
  );
}
function Reconcile({ message, onDone }: { message: Row; onDone: () => void }) {
  const [resolution, setResolution] = useState("rejected");
  const [providerMessageId, setProviderMessageId] = useState("");
  const [evidence, setEvidence] = useState("");
  const action = useAction([
    "/admin/operations",
    "/whatsapp/outcomes/uncertain",
  ]);
  const ready =
    evidence.trim().length >= 10 &&
    (resolution === "rejected" || providerMessageId.trim().length > 0);
  return (
    <div className="part3-form">
      <Select
        label="Evidence-backed resolution"
        value={resolution}
        onChange={setResolution}
        options={[
          ["rejected", "Rejected"],
          ["accepted", "Accepted"],
        ]}
      />
      {resolution === "accepted" && (
        <label>
          Verified provider message ID
          <input
            value={providerMessageId}
            onChange={(e) => setProviderMessageId(e.target.value)}
          />
        </label>
      )}
      <label>
        Independent evidence
        <textarea
          value={evidence}
          onChange={(e) => setEvidence(e.target.value)}
          minLength={10}
        />
      </label>
      <Confirm
        label="Reconcile outcome"
        disabled={!ready || action.isPending}
        onConfirm={() =>
          action.mutate(
            {
              method: "POST",
              path: `/whatsapp/outcomes/${message.id}/reconcile`,
              body: {
                resolution,
                evidence: evidence.trim(),
                ...(resolution === "accepted" && {
                  providerMessageId: providerMessageId.trim(),
                }),
              },
            },
            { onSuccess: onDone },
          )
        }
      />
      <Notice action={action} />
    </div>
  );
}
type PolicySettings = {
  default_timezone: string;
  default_contact_days: number[];
  default_contact_start: string;
  default_contact_end: string;
  proactive_cooldown_hours: number;
  proactive_customer_daily_cap: number;
  proactive_daily_cap: number;
  operational_daily_cap: number;
  version: number;
  updated_at: string;
};
type PolicyDraft = {
  timezone: string;
  contactDays: number[];
  contactStart: string;
  contactEnd: string;
  proactiveCooldownHours: string;
  proactiveCustomerDailyCap: string;
  proactiveDailyCap: string;
  operationalDailyCap: string;
};
export const policyDraft = (row: PolicySettings): PolicyDraft => ({
  timezone: row.default_timezone,
  contactDays: row.default_contact_days,
  contactStart: row.default_contact_start.slice(0, 5),
  contactEnd: row.default_contact_end.slice(0, 5),
  proactiveCooldownHours: String(row.proactive_cooldown_hours),
  proactiveCustomerDailyCap: String(row.proactive_customer_daily_cap),
  proactiveDailyCap: String(row.proactive_daily_cap),
  operationalDailyCap: String(row.operational_daily_cap),
});
export const policyDraftSchema = z
  .object({
    expectedVersion: z.number().int().positive(),
    timezone: z
      .string()
      .min(1)
      .max(64)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }),
    contactDays: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .refine((days) => new Set(days).size === days.length),
    contactStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    contactEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    proactiveCooldownHours: z.coerce.number().int().min(0).max(720),
    proactiveCustomerDailyCap: z.coerce.number().int().min(1).max(100),
    proactiveDailyCap: z.coerce.number().int().min(1).max(1000000),
    operationalDailyCap: z.coerce.number().int().min(1).max(1000000),
  })
  .refine((v) => v.contactStart < v.contactEnd, {
    path: ["contactEnd"],
    message: "Contact end must follow start",
  });
export function SettingsPage() {
  const { staff } = useAuth();
  const policy = useRecord<PolicySettings>("/admin/communication-policy");
  const action = useAction(["/admin/communication-policy"]);
  const [draft, setDraft] = useState<PolicyDraft | null>(null);
  const [loadedVersion, setLoadedVersion] = useState(0);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  if (policy.data && loadedVersion !== policy.data.version && !draft) {
    setDraft(policyDraft(policy.data));
    setLoadedVersion(policy.data.version);
  }
  const original = policy.data && policyDraft(policy.data);
  const changed =
    draft && original && JSON.stringify(draft) !== JSON.stringify(original);
  const field = (key: keyof PolicyDraft, value: string | number[]) =>
    setDraft((d) => d && { ...d, [key]: value });
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || !policy.data) return;
    const parsed = policyDraftSchema.safeParse({
      ...draft,
      expectedVersion: loadedVersion,
    });
    if (!parsed.success) {
      setFieldErrors(
        Object.fromEntries(
          parsed.error.issues.map((issue) => [
            String(issue.path[0]),
            issue.message,
          ]),
        ),
      );
      setError("Review the highlighted policy fields before saving.");
      return;
    }
    setError("");
    setFieldErrors({});
    try {
      const saved = await action.mutateAsync({
        method: "PUT",
        path: "/admin/communication-policy",
        body: parsed.data,
      });
      setDraft(policyDraft(saved as unknown as PolicySettings));
      setLoadedVersion(Number(saved.version));
    } catch (cause) {
      if (
        cause &&
        typeof cause === "object" &&
        "status" in cause &&
        cause.status === 409
      )
        setConflict(true);
    }
  }
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Workspace and communication configuration</p>
        </div>
      </div>
      <section className="panel">
        <h2>Authenticated account</h2>
        <p>
          {staff?.displayName} · {staff?.role} · {staff?.userId}
        </p>
      </section>
      <section className="panel">
        <h2>Communication policy</h2>
        <p>
          Persisted dispatch defaults. All sending still requires the backend's
          consent, opt-out, template, window, and reservation checks.
        </p>
        <p>
          Contact days and hours use the business timezone. Cooldown spaces
          proactive contact per customer; the customer cap limits rolling daily
          reservations. Proactive and operational daily limits cap separate
          reservation categories.
        </p>
        <State query={policy}>
          {draft && (
            <form className="part3-form" onSubmit={save}>
              <p>
                Version {policy.data?.version} · Updated{" "}
                {date(policy.data?.updated_at)}{" "}
                {changed && (
                  <strong className="unsaved-note">· Unsaved changes</strong>
                )}
              </p>
              <label>
                Business timezone
                <input
                  required
                  value={draft.timezone}
                  onChange={(e) => field("timezone", e.target.value)}
                />
                {fieldErrors.timezone && (
                  <small role="alert">
                    Use a valid IANA timezone, such as Asia/Kolkata.
                  </small>
                )}
              </label>
              <div>
                <strong>Applicable contact days</strong>
                <div className="part3-days">
                  {[
                    [1, "Mon"],
                    [2, "Tue"],
                    [3, "Wed"],
                    [4, "Thu"],
                    [5, "Fri"],
                    [6, "Sat"],
                    [7, "Sun"],
                  ].map(([day, label]) => (
                    <label key={day}>
                      <input
                        type="checkbox"
                        checked={draft.contactDays.includes(Number(day))}
                        onChange={(e) =>
                          field(
                            "contactDays",
                            e.target.checked
                              ? [...draft.contactDays, Number(day)].sort()
                              : draft.contactDays.filter((n) => n !== day),
                          )
                        }
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {fieldErrors.contactDays && (
                  <small role="alert">Select at least one contact day.</small>
                )}
              </div>
              <div className="part3-two">
                <label>
                  Contact start
                  <input
                    required
                    type="time"
                    value={draft.contactStart}
                    onChange={(e) => field("contactStart", e.target.value)}
                  />
                </label>
                {fieldErrors.contactStart && (
                  <small role="alert">Enter a valid start time.</small>
                )}
                <label>
                  Contact end
                  <input
                    required
                    type="time"
                    value={draft.contactEnd}
                    onChange={(e) => field("contactEnd", e.target.value)}
                  />
                </label>
                {fieldErrors.contactEnd && (
                  <small role="alert">End time must follow start time.</small>
                )}
              </div>
              {[
                [
                  "proactiveCooldownHours",
                  "Proactive cooldown (hours)",
                  0,
                  720,
                ],
                [
                  "proactiveCustomerDailyCap",
                  "Customer reservations per rolling day",
                  1,
                  100,
                ],
                [
                  "proactiveDailyCap",
                  "Daily proactive reservation limit",
                  1,
                  1000000,
                ],
                [
                  "operationalDailyCap",
                  "Daily operational reservation limit",
                  1,
                  1000000,
                ],
              ].map(([key, label, min, max]) => (
                <label key={String(key)}>
                  {label}
                  <input
                    required
                    type="number"
                    min={Number(min)}
                    max={Number(max)}
                    step="1"
                    value={String(draft[key as keyof PolicyDraft])}
                    onChange={(e) =>
                      field(key as keyof PolicyDraft, e.target.value)
                    }
                  />
                  {fieldErrors[String(key)] && (
                    <small role="alert">
                      Enter a whole number from {min} to {max}.
                    </small>
                  )}
                </label>
              ))}
              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}
              <Notice action={action} />
              <div className="head-actions">
                <button
                  className="button primary"
                  disabled={!changed || action.isPending}
                >
                  Save policy
                </button>
                <button
                  type="button"
                  className="button"
                  disabled={!changed || action.isPending}
                  onClick={() => {
                    setDraft(original || null);
                    setError("");
                  }}
                >
                  Discard changes
                </button>
              </div>
              {conflict && (
                <div className="alert" role="alert">
                  <p>
                    A newer policy version exists. Your draft was not saved.
                    Refresh the policy, review its values, then reapply your
                    changes.
                  </p>
                  <button
                    type="button"
                    className="button"
                    onClick={async () => {
                      const current = await policy.refetch();
                      if (current.data) {
                        setDraft(policyDraft(current.data));
                        setLoadedVersion(current.data.version);
                        setConflict(false);
                        setError("");
                      }
                    }}
                  >
                    Refresh and review current policy
                  </button>
                </div>
              )}
            </form>
          )}
        </State>
      </section>
      <section className="panel">
        <h2>Automation and recurring campaigns</h2>
        <p>
          Automation rollout flags and credentials are deployment settings and
          are unavailable here. Recurring campaign schedules and limits can be
          managed on their individual records.
        </p>
        <Link to="/recurring-campaigns">Manage recurring campaigns</Link>
      </section>
    </>
  );
}
