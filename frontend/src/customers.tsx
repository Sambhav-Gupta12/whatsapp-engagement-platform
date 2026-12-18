import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "./auth";
import { consentEvidenceValid } from "./feature-rules";
import {
  useAction,
  useList,
  useRecord,
  Heading,
  State,
  Pager,
  Select,
  Search,
  Field,
  Badge,
  Notice,
  Confirm,
  date,
  string,
  uuid,
  type Row,
} from "./feature-core";

type Customer = Row & {
  id: string;
  display_name: string;
  phone_e164: string;
  consent_status: string;
  status: string;
  is_test: boolean;
  tags?: unknown[];
  interests?: string[];
  segment_ids?: string[];
};
const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const readable = (value: unknown) =>
  typeof value === "string" && value.trim()
    ? value
        .replace(/_/g, " ")
        .replace(/\b\w/g, (letter) => letter.toUpperCase())
    : "Not set";
const dayList = (value: unknown) =>
  Array.isArray(value) && value.length
    ? value
        .map((day) => dayNames[Number(day) - 1])
        .filter(Boolean)
        .join(", ")
    : "Not set";
function CustomerForm({
  customer,
  onDone,
}: {
  customer?: Customer;
  onDone: () => void;
}) {
  const [name, setName] = useState(customer?.display_name || "");
  const [phone, setPhone] = useState(customer?.phone_e164 || "");
  const [language, setLanguage] = useState(
    String(customer?.preferred_language || ""),
  );
  const [tags, setTags] = useState(
    (customer?.tags || [])
      .map((t) => (typeof t === "string" ? t : String((t as Row).name)))
      .join(", "),
  );
  const [interests, setInterests] = useState(
    (customer?.interests || []).join(", "),
  );
  const [test, setTest] = useState(customer?.is_test ?? true);
  const [status, setStatus] = useState(customer?.status || "active");
  const action = useAction([
    "/customers",
    ...(customer ? [`/customers/${customer.id}`] : []),
  ]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (action.isPending) return;
    action.mutate(
      {
        method: customer ? "PUT" : "POST",
        path: customer ? `/customers/${customer.id}` : "/customers",
        body: {
          phone,
          displayName: name.trim(),
          preferredLanguage: language || null,
          preferences: customer?.preferences || {},
          tags: tags
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
          interests: interests
            .split(",")
            .map((v) => v.trim())
            .filter(Boolean),
          isTest: test,
          ...(customer ? { status } : {}),
        },
      },
      { onSuccess: onDone },
    );
  };
  return (
    <form className="panel feature-form" onSubmit={submit}>
      <h2>{customer ? "Edit customer" : "Create customer"}</h2>
      <Field label="Name" value={name} onChange={setName} required />
      <Field label="Phone" value={phone} onChange={setPhone} required />
      <Select
        label="Language"
        value={language}
        onChange={setLanguage}
        options={[
          ["", "Unspecified"],
          ["en", "English"],
          ["hi", "Hindi"],
          ["hinglish", "Hinglish"],
        ]}
      />
      <Field label="Tags (comma separated)" value={tags} onChange={setTags} />
      <Field
        label="Interests (comma separated)"
        value={interests}
        onChange={setInterests}
      />
      {customer && (
        <Select
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            ["active", "Active"],
            ["archived", "Archived"],
          ]}
        />
      )}
      <label className="field checkbox">
        <input
          type="checkbox"
          checked={test}
          onChange={(e) => setTest(e.target.checked)}
        />
        Test customer
      </label>
      <button className="button primary" disabled={action.isPending}>
        {action.isPending ? "Saving…" : "Save customer"}
      </button>
      <Notice action={action} />
    </form>
  );
}
export function CustomersPage() {
  const { staff } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [consent, setConsent] = useState("");
  const [segment, setSegment] = useState("");
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const [form, setForm] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const list = useList<Customer>("/customers", {
    page,
    pageSize: 25,
    ...(search && { search }),
    ...(status && { status }),
    ...(consent && { consent }),
    ...(uuid.test(segment) && { segmentId: segment }),
  });
  return (
    <>
      <Heading
        title="Customers"
        description="Profiles, consent and communication context"
        action={
          staff?.role === "admin" && (
            <div className="head-actions">
              <button
                className="button"
                onClick={() => setImportOpen(!importOpen)}
              >
                Import CSV
              </button>
              <button className="button primary" onClick={() => setForm(!form)}>
                New customer
              </button>
            </div>
          )
        }
      />
      {form && <CustomerForm onDone={() => setForm(false)} />}
      {importOpen && <CsvImport />}
      <div className="filter-row">
        <Search
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          label="Search name or phone"
        />
        <Select
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ["active", "Active"],
            ["archived", "Archived"],
          ]}
        />
        <Select
          label="Consent"
          value={consent}
          onChange={(v) => {
            setConsent(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ["granted", "Granted"],
            ["revoked", "Revoked"],
            ["unknown", "Unknown"],
          ]}
        />
        <Select
          label="Segment"
          value={segment}
          onChange={(v) => {
            setSegment(v);
            setPage(1);
          }}
          options={[
            ["", "All segments"],
            ...(segments.data?.segments || []).map(
              (s) => [String(s.id), String(s.name)] as [string, string],
            ),
          ]}
        />
      </div>
      <section className="panel">
        <State query={list}>
          {list.data?.items.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th>Status</th>
                    <th>Consent</th>
                    <th>Tags</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/customers/${c.id}`}>{c.display_name}</Link>
                      </td>
                      <td>{c.phone_e164}</td>
                      <td>
                        <Badge>{c.status}</Badge>
                      </td>
                      <td>
                        <Badge>{c.consent_status}</Badge>
                      </td>
                      <td>
                        {(c.tags || [])
                          .map((t) =>
                            typeof t === "string" ? t : String((t as Row).name),
                          )
                          .join(", ") || "—"}
                      </td>
                      <td>{date(c.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No customers match these filters.</p>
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
function CsvImport() {
  const [file, setFile] = useState<File | null>(null);
  const [country, setCountry] = useState("");
  const [test, setTest] = useState(true);
  const [result, setResult] = useState<Row | null>(null);
  const [error, setError] = useState("");
  const action = useAction(["/customers"]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file || action.isPending) return;
    if (file.size > 200 * 1024) {
      setError("CSV must be at most 200 KB.");
      return;
    }
    const body = await file.text();
    const lines = body.split(/\r?\n/).filter(Boolean);
    if (!/^(?:\uFEFF)?phone,display_name(?:,|$)/.test(lines[0] || "")) {
      setError("CSV must start with phone,display_name headers.");
      return;
    }
    if (lines.length > 501) {
      setError("CSV supports at most 500 rows.");
      return;
    }
    setError("");
    action.mutate(
      {
        method: "POST",
        path: "/customers/import",
        body,
        contentType: "text/csv",
        params: {
          ...(country && { defaultCountry: country }),
          isTest: String(test),
        },
      },
      { onSuccess: (data) => setResult(data) },
    );
  };
  return (
    <form className="panel feature-form" onSubmit={submit}>
      <h2>Import customers</h2>
      <label className="field">
        CSV file
        <input
          type="file"
          accept=".csv,text/csv"
          required
          onChange={(e) => setFile(e.target.files?.[0] || null)}
        />
      </label>
      <Field
        label="Default country code (optional)"
        value={country}
        onChange={setCountry}
      />
      <label className="field checkbox">
        <input
          type="checkbox"
          checked={test}
          onChange={(e) => setTest(e.target.checked)}
        />
        Mark imported customers as test
      </label>
      <p>
        Requires phone,display_name. Up to 500 rows and 200 KB. Import does not
        grant consent.
      </p>
      <button className="button primary" disabled={action.isPending}>
        Import
      </button>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <Notice action={action} />
      {result && (
        <p role="status">
          Created {Number(result.created ?? 0)} customers.{" "}
          {Array.isArray(result.duplicates) && result.duplicates.length > 0
            ? `Duplicate CSV rows: ${result.duplicates.join(", ")}.`
            : "No duplicates reported."}
        </p>
      )}
    </form>
  );
}
function ContactPreferencesForm({
  customerId,
  current,
}: {
  customerId: string;
  current: Row;
}) {
  const [timezone, setTimezone] = useState(String(current.timezone || ""));
  const [days, setDays] = useState<number[]>(
    Array.isArray(current.days) ? (current.days as number[]) : [],
  );
  const [start, setStart] = useState(String(current.start || ""));
  const [end, setEnd] = useState(String(current.end || ""));
  const action = useAction([
    `/customers/${customerId}/contact-preferences`,
    `/customers/${customerId}/activities`,
  ]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (action.isPending) return;
    action.mutate({
      method: "PUT",
      path: `/customers/${customerId}/contact-preferences`,
      body: {
        timezone: timezone.trim() || null,
        days: days.length ? days : null,
        start: start || null,
        end: end || null,
      },
    });
  };
  return (
    <form className="feature-form customer-preference-form" onSubmit={submit}>
      <h3>Set customer schedule</h3>
      <Field
        label="Timezone (blank uses business default)"
        value={timezone}
        onChange={setTimezone}
      />
      <div
        className="customer-day-list"
        role="group"
        aria-label="Allowed contact days"
      >
        {dayNames.map((label, index) => (
          <label className="customer-day-chip" key={label}>
            <input
              type="checkbox"
              checked={days.includes(index + 1)}
              onChange={(e) =>
                setDays(
                  e.target.checked
                    ? [...days, index + 1].sort()
                    : days.filter((d) => d !== index + 1),
                )
              }
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <div className="customer-time-row">
        <Field
          label="Start time (optional)"
          value={start}
          onChange={setStart}
          type="time"
        />
        <Field
          label="End time (optional)"
          value={end}
          onChange={setEnd}
          type="time"
        />
      </div>
      <button className="button" disabled={action.isPending}>
        Save contact preferences
      </button>
      <Notice action={action} />
    </form>
  );
}
export function CustomerPage() {
  const { id } = useParams();
  const { staff } = useAuth();
  const navigate = useNavigate();
  const detail = useRecord<{ customer: Customer }>(`/customers/${id}`);
  const customer = detail.data?.customer;
  const consent = useRecord<{ events: Row[] }>(`/customers/${id}/consent`);
  const restrictions = useRecord<{ restrictions: Row[] }>(
    `/customers/${id}/marketing-restrictions`,
  );
  const preferences = useRecord<{ contactPreferences: Row }>(
    `/customers/${id}/contact-preferences`,
  );
  const activities = useList<Row>(`/customers/${id}/activities`, {
    page: 1,
    pageSize: 25,
  });
  const messages = useList<Row>(`/customers/${id}/messages`, {
    page: 1,
    pageSize: 25,
  });
  const leads = useList<Row>("/leads", {
    page: 1,
    pageSize: 25,
    customerId: id || "",
  });
  const followUps = useList<Row>("/follow-ups", {
    page: 1,
    pageSize: 25,
    customerId: id || "",
  });
  const memories = useRecord<Row[]>(`/engagement/customers/${id}/memories`);
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const [edit, setEdit] = useState(false);
  const [decision, setDecision] = useState("revoked");
  const [source, setSource] = useState("customer_request");
  const [evidence, setEvidence] = useState("");
  const [selectedSegments, setSelectedSegments] = useState<string[]>([]);
  useEffect(() => {
    if (customer?.segment_ids) setSelectedSegments(customer.segment_ids);
  }, [customer?.segment_ids]);
  const [resolution, setResolution] = useState("");
  const action = useAction([
    `/customers/${id}`,
    `/customers/${id}/consent`,
    `/customers`,
    `/segments`,
    `/customers/${id}/marketing-restrictions`,
    `/customers/${id}/contact-preferences`,
    "/leads",
    "/follow-ups",
    "/conversations",
  ]);
  const submitConsent = (e: FormEvent) => {
    e.preventDefault();
    if (
      !consentEvidenceValid(decision, source, evidence, staff?.role || "") ||
      action.isPending
    )
      return;
    action.mutate({
      method: "POST",
      path: `/customers/${id}/consent`,
      body: {
        decision,
        source,
        evidenceReference: evidence.trim(),
        occurredAt: new Date().toISOString(),
      },
    });
  };
  return (
    <>
      <div className="customer-detail-page">
        <State query={detail}>
          <>
            <header className="panel customer-hero">
              <div>
                <Link className="customer-back" to="/customers">
                  ← All customers
                </Link>
                <h1>{customer?.display_name || "Customer"}</h1>
                <p>{customer?.phone_e164 || "Phone not set"}</p>
                <div className="customer-hero-badges">
                  <Badge>{readable(customer?.status)}</Badge>
                  <Badge>{readable(customer?.consent_status)} consent</Badge>
                  <span>
                    {customer?.is_test ? "Test customer" : "Live customer"}
                  </span>
                </div>
              </div>
              {staff?.role === "admin" && (
                <div className="customer-hero-actions">
                  <button className="button" onClick={() => setEdit(!edit)}>
                    Edit customer
                  </button>
                  <Confirm
                    label="Archive customer"
                    disabled={action.isPending}
                    onConfirm={() =>
                      action.mutate(
                        { method: "DELETE", path: `/customers/${id}` },
                        { onSuccess: () => navigate("/customers") },
                      )
                    }
                  />
                </div>
              )}
            </header>
            {edit && customer && (
              <CustomerForm customer={customer} onDone={() => setEdit(false)} />
            )}
            <Notice action={action} />
            <div className="customer-detail-grid">
              <section className="panel customer-card">
                <h2>Profile</h2>
                <dl className="customer-facts">
                  <div>
                    <dt>Preferred language</dt>
                    <dd>{readable(customer?.preferred_language)}</dd>
                  </div>
                  <div>
                    <dt>Customer type</dt>
                    <dd>{customer?.is_test ? "Test" : "Live"}</dd>
                  </div>
                  <div>
                    <dt>Tags</dt>
                    <dd>
                      {(customer?.tags || [])
                        .map((tag) =>
                          typeof tag === "string"
                            ? tag
                            : String((tag as Row).name ?? ""),
                        )
                        .filter(Boolean)
                        .join(", ") || "None"}
                    </dd>
                  </div>
                  <div>
                    <dt>Interests</dt>
                    <dd>{(customer?.interests || []).join(", ") || "None"}</dd>
                  </div>
                </dl>
              </section>
              <section className="panel customer-card">
                <h2>Consent history</h2>
                <p>
                  Communication consent governs whether outreach is allowed.
                  Revoking it blocks future proactive contact; granting it
                  requires recorded evidence.
                </p>
                <State query={consent}>
                  {consent.data?.events.length ? (
                    consent.data.events.map((e, i) => (
                      <div className="customer-list-row" key={i}>
                        <div>
                          <Badge>{readable(e.decision)}</Badge>
                          <strong>{readable(e.source)}</strong>
                        </div>
                        <small>{date(e.occurred_at)}</small>
                        <span>
                          Evidence: {string(e.evidence_reference) || "Not set"}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">
                      No consent events recorded.
                    </p>
                  )}
                </State>
                <form
                  onSubmit={submitConsent}
                  className="feature-form customer-consent-form"
                >
                  <h3>Record an event</h3>
                  <Select
                    label="Decision"
                    value={decision}
                    onChange={setDecision}
                    options={
                      staff?.role === "admin"
                        ? [
                            ["revoked", "Revoke"],
                            ["granted", "Grant"],
                          ]
                        : [["revoked", "Revoke"]]
                    }
                  />
                  <Select
                    label="Source"
                    value={source}
                    onChange={setSource}
                    options={[
                      ["customer_request", "Customer request"],
                      ["web_form", "Web form"],
                      ["in_person", "In person"],
                      ["other", "Other"],
                    ]}
                  />
                  <Field
                    label="Evidence reference"
                    value={evidence}
                    onChange={setEvidence}
                    required
                  />
                  <button
                    className="button primary"
                    disabled={
                      !consentEvidenceValid(
                        decision,
                        source,
                        evidence,
                        staff?.role || "",
                      ) || action.isPending
                    }
                  >
                    Record consent event
                  </button>
                </form>
              </section>
              <section className="panel customer-card">
                <h2>Communication controls</h2>
                <p>
                  Marketing restrictions are separate from general communication
                  consent and can block promotional campaigns even when consent
                  is granted.
                </p>
                <State query={restrictions}>
                  {restrictions.data?.restrictions.length ? (
                    restrictions.data.restrictions.map((r) => (
                      <div className="customer-list-row" key={string(r.id)}>
                        <div>
                          <strong>
                            {readable(r.restriction_type || r.kind)}
                          </strong>
                          <Badge>{readable(r.status)}</Badge>
                        </div>
                        {staff?.role === "admin" && r.status === "active" && (
                          <>
                            <Field
                              label="Resolution reason"
                              value={resolution}
                              onChange={setResolution}
                            />
                            <Confirm
                              label="Resolve restriction"
                              disabled={
                                action.isPending || resolution.trim().length < 3
                              }
                              onConfirm={() =>
                                action.mutate({
                                  method: "POST",
                                  path: `/customers/${id}/marketing-restrictions/${r.id}/resolve`,
                                  body: { reason: resolution.trim() },
                                })
                              }
                            />
                          </>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">
                      No marketing restrictions recorded.
                    </p>
                  )}
                </State>
                <h3>Contact preferences</h3>
                <State query={preferences}>
                  <dl className="customer-facts">
                    <div>
                      <dt>Timezone</dt>
                      <dd>
                        {String(
                          preferences.data?.contactPreferences
                            .effectiveTimezone || "Not set",
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Allowed days</dt>
                      <dd>
                        {dayList(
                          preferences.data?.contactPreferences.effectiveDays,
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Contact hours</dt>
                      <dd>
                        {String(
                          preferences.data?.contactPreferences.effectiveStart ||
                            "Not set",
                        )}{" "}
                        –{" "}
                        {String(
                          preferences.data?.contactPreferences.effectiveEnd ||
                            "Not set",
                        )}
                      </dd>
                    </div>
                  </dl>
                  <p className="customer-note">
                    Customer settings override the business schedule. Blank
                    fields use the business defaults shown above.
                  </p>
                  {staff?.role === "admin" &&
                    preferences.data?.contactPreferences && (
                      <ContactPreferencesForm
                        key={JSON.stringify(
                          preferences.data.contactPreferences,
                        )}
                        customerId={id || ""}
                        current={preferences.data.contactPreferences}
                      />
                    )}
                </State>
              </section>
              <section className="panel customer-card">
                <h2>Segments</h2>
                <p className="customer-note">
                  Select the groups this customer belongs to.
                </p>
                <State query={segments}>
                  {segments.data?.segments.length ? (
                    segments.data.segments.map((s) => (
                      <label
                        key={string(s.id)}
                        className="customer-segment-row"
                      >
                        <input
                          type="checkbox"
                          disabled={staff?.role !== "admin"}
                          checked={selectedSegments.includes(String(s.id))}
                          onChange={(e) =>
                            setSelectedSegments(
                              e.target.checked
                                ? [...selectedSegments, String(s.id)]
                                : selectedSegments.filter((v) => v !== s.id),
                            )
                          }
                        />
                        <span>{string(s.name)}</span>
                      </label>
                    ))
                  ) : (
                    <p className="customer-empty">No segments available.</p>
                  )}
                </State>
                {staff?.role === "admin" && (
                  <button
                    className="button"
                    disabled={action.isPending}
                    onClick={() =>
                      action.mutate({
                        method: "PUT",
                        path: `/customers/${id}/segments`,
                        body: { segmentIds: selectedSegments },
                      })
                    }
                  >
                    Save memberships
                  </button>
                )}
              </section>
              <section className="panel customer-card">
                <h2>Related leads and follow-ups</h2>
                <h3>Leads</h3>
                <State query={leads}>
                  {leads.data?.items.length ? (
                    leads.data.items.map((l) => (
                      <div className="customer-list-row" key={string(l.id)}>
                        <Link to={`/leads/${l.id}`}>View lead</Link>
                        <Badge>{readable(l.status)}</Badge>
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">No related leads.</p>
                  )}
                </State>
                <h3>Follow-ups</h3>
                <State query={followUps}>
                  {followUps.data?.items.length ? (
                    followUps.data.items.map((f) => (
                      <div className="customer-list-row" key={string(f.id)}>
                        <Link to={`/follow-ups?customerId=${id}`}>
                          {string(f.reason) || "Follow-up"}
                        </Link>
                        <small>Due {date(f.due_at)}</small>
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">No follow-ups scheduled.</p>
                  )}
                </State>
              </section>
              <section className="panel customer-card">
                <h2>Customer memory</h2>
                <State query={memories}>
                  {memories.data?.length ? (
                    memories.data.map((m) => (
                      <div className="customer-list-row" key={string(m.id)}>
                        <div>
                          <Badge>{readable(m.status)}</Badge>
                          <strong>{readable(m.kind)}</strong>
                        </div>
                        <span>{string(m.value)}</span>
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">
                      No customer memory recorded.
                    </p>
                  )}
                </State>
              </section>
              <section className="panel customer-card">
                <h2>Activity</h2>
                <State query={activities}>
                  {activities.data?.items.length ? (
                    activities.data.items.map((a) => (
                      <div className="customer-list-row" key={string(a.id)}>
                        <strong>{readable(a.activity_type || a.type)}</strong>
                        <small>{date(a.created_at)}</small>
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">No activity yet.</p>
                  )}
                </State>
              </section>
              <section className="panel customer-card">
                <h2>Conversation history</h2>
                <State query={messages}>
                  {messages.data?.items.length ? (
                    messages.data.items.map((m) => (
                      <div className="customer-list-row" key={string(m.id)}>
                        <div>
                          <Badge>{readable(m.direction)}</Badge>
                          <small>{date(m.created_at)}</small>
                        </div>
                        <Link to={`/inbox/${m.conversation_id}`}>
                          {typeof m.body === "string"
                            ? m.body
                            : "Open conversation"}
                        </Link>
                      </div>
                    ))
                  ) : (
                    <p className="customer-empty">
                      No conversation history yet.
                    </p>
                  )}
                </State>
              </section>
            </div>
          </>
        </State>
      </div>
    </>
  );
}
export function SegmentsPage() {
  const { staff } = useAuth();
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("active");
  const [editing, setEditing] = useState("");
  const action = useAction(["/segments"]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    action.mutate(
      {
        method: editing ? "PUT" : "POST",
        path: editing ? `/segments/${editing}` : "/segments",
        body: { name: name.trim(), description: description.trim(), status },
      },
      {
        onSuccess: () => {
          setName("");
          setDescription("");
          setEditing("");
        },
      },
    );
  };
  return (
    <>
      <Heading
        title="Segments"
        description="Static targeting groups; membership does not guarantee messaging eligibility."
      />
      <div className="feature-grid segments-grid">
        <section className="panel">
          <State query={segments}>
            {segments.data?.segments.length ? (
              segments.data.segments.map((s) => (
                <div key={string(s.id)} className="list-row">
                  <strong>{string(s.name)}</strong>
                  <Badge>{string(s.status)}</Badge>
                  <p>{string(s.description)}</p>
                  {staff?.role === "admin" && (
                    <button
                      className="button"
                      onClick={() => {
                        setEditing(String(s.id));
                        setName(String(s.name));
                        setDescription(String(s.description || ""));
                        setStatus(String(s.status));
                      }}
                    >
                      Edit
                    </button>
                  )}
                </div>
              ))
            ) : (
              <p>No segments.</p>
            )}
          </State>
        </section>
        {staff?.role === "admin" && (
          <form className="panel feature-form" onSubmit={submit}>
            <h2>{editing ? "Edit segment" : "Create segment"}</h2>
            <Field label="Name" value={name} onChange={setName} required />
            <Field
              label="Description"
              value={description}
              onChange={setDescription}
            />
            <Select
              label="Status"
              value={status}
              onChange={setStatus}
              options={[
                ["active", "Active"],
                ["inactive", "Inactive"],
              ]}
            />
            <button
              className="button primary"
              disabled={action.isPending || !name.trim()}
            >
              Save segment
            </button>
            <Notice action={action} />
          </form>
        )}
      </div>
    </>
  );
}
