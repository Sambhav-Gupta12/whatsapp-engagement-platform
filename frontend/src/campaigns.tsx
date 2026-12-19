import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { parseRecipientPage } from "./campaign-recipient-contract";
import { TemplatePreview } from "./template-preview";
import { campaignEntityLabel, campaignEntityNames } from "./campaign-lookup";
import { useEvidenceScope } from "./evidence-scope";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiGet } from "./api";
import {
  useAction,
  useApi,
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
import {
  futureLocalDate,
  localDateTimeMinimum,
  templateMappingComplete,
} from "./feature-rules";

type Campaign = Row & {
  id: string;
  name: string;
  status: string;
  segment_id: string;
  template_id: string;
  relevance_topic?: string;
  parameter_map?: Record<string, string>;
  scheduled_at?: string;
};
type Eligibility = {
  customerId: string;
  displayName: string;
  status: string;
  reason: string;
  nextAt?: string | null;
  contactTimezone?: string;
};
const eligibilityReasons: Record<string, string> = {
  ALLOWED: "Eligible now",
  CONTACT_HOURS: "Outside contact hours",
  COOLDOWN: "Proactive cooldown",
  CUSTOMER_FREQUENCY_CAP: "Customer daily limit",
  PROACTIVE_DAILY_CAP: "Daily proactive limit",
  OPERATIONAL_DAILY_CAP: "Daily operational limit",
  CONSENT_REQUIRED: "Consent required",
  MARKETING_RESTRICTED: "Marketing restricted",
  HUMAN_TAKEOVER: "Human takeover",
  UNRESOLVED_COMPLAINT: "Unresolved complaint",
  TEMPLATE_INELIGIBLE: "Template unavailable",
  CUSTOMER_INELIGIBLE: "Customer ineligible",
  IRRELEVANT_CAMPAIGN: "Campaign relevance mismatch",
  NEGATIVE_INTEREST: "Customer declined this topic",
};
export const businessReason = (code: unknown) => {
  const value = String(code || "");
  return (
    eligibilityReasons[value] ||
    value.toLowerCase().replaceAll("_", " ") ||
    "No reason recorded"
  );
};
export const recurrenceDate = (value: unknown, timezone: unknown) => {
  if (!value) return "â€”";
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: String(timezone || "UTC"),
    }).format(new Date(String(value)));
  } catch {
    return date(value);
  }
};
function RecipientCustomer({ id }: { id: string }) {
  const customer = useRecord<Row>(`/customers/${id}`);
  return (
    <span className="campaign-recipient-name">
      <Link to={`/customers/${id}`}>
        {customer.data?.display_name
          ? string(customer.data.display_name)
          : customer.isPending
            ? "Loading customerâ€¦"
            : "Unavailable customer"}
      </Link>
      {!customer.isPending && !customer.data?.display_name && (
        <details>
          <summary>Diagnostic ID</summary>
          <code>{id}</code>
        </details>
      )}
    </span>
  );
}
export function CampaignEligibility({ preview }: { preview?: Row }) {
  return (
    <>
      <div className="stats-grid">
        <p>Targeted: {string(preview?.segmentCount)}</p>
        <p>Eligible: {string(preview?.eligibleNow)}</p>
        <p>Deferred: {string(preview?.deferredNow)}</p>
        <p>Blocked: {string(preview?.policyBlockedNow)}</p>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Status</th>
              <th>Reason</th>
              <th>Next evaluation</th>
            </tr>
          </thead>
          <tbody>
            {(
              (preview?.recipientEligibility as Eligibility[] | undefined) || []
            ).map((item) => (
              <tr key={item.customerId}>
                <td>{item.displayName}</td>
                <td>
                  <Badge>{item.status}</Badge>
                </td>
                <td>{eligibilityReasons[item.reason] || item.reason}</td>
                <td>
                  {item.nextAt
                    ? new Intl.DateTimeFormat(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: item.contactTimezone || "Asia/Kolkata",
                      }).format(new Date(item.nextAt))
                    : "â€”"}
                  {item.nextAt
                    ? ` (${item.contactTimezone || "Asia/Kolkata"})`
                    : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!((preview?.recipientEligibility as Eligibility[] | undefined) || [])
        .length && <p>No current eligibility records in this preview.</p>}
      {Number(preview?.segmentCount || 0) >
        Number(preview?.recipientEligibilityLimit || 100) && (
        <p>Showing the first 100 customers.</p>
      )}
    </>
  );
}
type Template = {
  id: string;
  name: string;
  approval_status: string;
  category: string;
  language_code: string;
  components: Row[];
};
function TemplatePicker({
  value,
  onChange,
  map,
  onMap,
}: {
  value: string;
  onChange: (v: string) => void;
  map: Record<string, string>;
  onMap: (m: Record<string, string>) => void;
}) {
  const templates = useRecord<{ templates: Template[] }>(
    "/whatsapp/templates/stored",
  );
  const token = useApi();
  const cache = useQueryClient();
  const sync = useMutation({
    mutationFn: () => apiGet("/whatsapp/templates", token),
    retry: false,
    onSuccess: () =>
      void cache.invalidateQueries({
        queryKey: ["/whatsapp/templates/stored"],
      }),
  });
  const selected = templates.data?.templates.find((t) => t.id === value);
  const body = selected?.components.find(
    (c) => String(c.type).toUpperCase() === "BODY",
  );
  const placeholders = [
    ...new Set(
      String(body?.text || "")
        .match(/{{\s*[1-9][0-9]*\s*}}/g)
        ?.map((s) => s.replace(/[^0-9]/g, "")) || [],
    ),
  ];
  return (
    <div>
      <h3>Approved marketing template</h3>
      <button
        type="button"
        className="button"
        disabled={sync.isPending}
        onClick={() => sync.mutate()}
      >
        Sync templates
      </button>
      {sync.isError && (
        <p className="alert" role="alert">
          {sync.error.message}
        </p>
      )}
      <State query={templates}>
        {templates.data?.templates.filter(
          (t) =>
            t.approval_status.toUpperCase() === "APPROVED" &&
            t.category.toUpperCase() === "MARKETING",
        ).length ? (
          <>
            <Select
              label="Approved template"
              value={value}
              onChange={onChange}
              options={[
                ["", "Select approved template"],
                ...(templates.data?.templates
                  .filter(
                    (t) =>
                      t.approval_status.toUpperCase() === "APPROVED" &&
                      t.category.toUpperCase() === "MARKETING",
                  )
                  .map(
                    (t) =>
                      [t.id, `${t.name} Â· ${t.language_code}`] as [
                        string,
                        string,
                      ],
                  ) || []),
              ]}
            />
          </>
        ) : (
          <p>
            No approved marketing templates are stored. Sync templates before
            creating a campaign.
          </p>
        )}
      </State>
      {selected && (
        <>
          <TemplatePreview
            name={selected.name}
            language={selected.language_code}
            category={selected.category}
            approval={selected.approval_status}
            components={selected.components}
          />
          <p>
            Map each numbered body placeholder to a customer field. For example,{" "}
            {"{{1}}"} â†’ Customer name. Current interest and requirement use
            available customer memory; check preview before scheduling.
          </p>
          {placeholders.map((key) => (
            <Select
              key={key}
              label={`Body parameter ${key}`}
              value={map[key] || ""}
              onChange={(v) => onMap({ ...map, [key]: v })}
              options={[
                ["", "Choose source"],
                ["display_name", "Customer name"],
                ["phone_e164", "Phone"],
                ["current_interest", "Current interest"],
                ["current_requirement", "Current requirement"],
              ]}
            />
          ))}
        </>
      )}
    </div>
  );
}
function CampaignForm({
  campaign,
  recurring = false,
  onClose,
}: {
  campaign?: Campaign;
  recurring?: boolean;
  onClose?: () => void;
}) {
  const navigate = useNavigate();
  const dialog = useRef<HTMLFormElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!onClose) return;
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);
  const onDialogKey = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") {
      if ((event.target as HTMLElement).closest(".entity-selector-menu"))
        return;
      event.preventDefault();
      onClose?.();
    }
    if (event.key !== "Tab" || !dialog.current) return;
    const focusable = Array.from(
      dialog.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    if (event.shiftKey && document.activeElement === focusable[0]) {
      event.preventDefault();
      focusable[focusable.length - 1]?.focus();
    } else if (
      !event.shiftKey &&
      document.activeElement === focusable[focusable.length - 1]
    ) {
      event.preventDefault();
      focusable[0]?.focus();
    }
  };
  const [name, setName] = useState(campaign?.name || "");
  const [segment, setSegment] = useState(campaign?.segment_id || "");
  const [template, setTemplate] = useState(campaign?.template_id || "");
  const [map, setMap] = useState<Record<string, string>>(
    campaign?.parameter_map || {},
  );
  const [topic, setTopic] = useState(campaign?.relevance_topic || "");
  const [dailyTime, setDailyTime] = useState(
    String(campaign?.daily_time || "09:00"),
  );
  const [timezone, setTimezone] = useState(
    String(campaign?.timezone || "Asia/Kolkata"),
  );
  const [target, setTarget] = useState(String(campaign?.max_recipients || 500));
  const [startDate, setStartDate] = useState(
    String(campaign?.start_date || ""),
  );
  const [endDate, setEndDate] = useState(String(campaign?.end_date || ""));
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const templates = useRecord<{ templates: Template[] }>(
    "/whatsapp/templates/stored",
  );
  const templateReady = templateMappingComplete(
    templates.data?.templates.find((t) => t.id === template),
    map,
  );
  const action = useAction([
    "/campaigns",
    "/campaigns/recurring",
    ...(campaign
      ? [`/campaigns/${campaign.id}`, `/campaigns/recurring/${campaign.id}`]
      : []),
  ]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (
      !uuid.test(template) ||
      !templateReady ||
      (recurring && !!endDate && !!startDate && endDate < startDate)
    )
      return;
    const body = {
      name: name.trim(),
      segmentId: segment,
      templateId: template,
      parameterMap: map,
      ...(topic.trim() && { relevanceTopic: topic.trim() }),
      ...(recurring
        ? {
            dailyTime,
            timezone,
            maxRecipients: Number(target),
            startDate: startDate || null,
            endDate: endDate || null,
          }
        : {}),
      ...(campaign && recurring
        ? { expectedVersion: Number(campaign.version) }
        : {}),
    };
    action.mutate(
      {
        method: campaign ? "PUT" : "POST",
        path: recurring
          ? campaign
            ? `/campaigns/recurring/${campaign.id}`
            : "/campaigns/recurring"
          : campaign
            ? `/campaigns/${campaign.id}`
            : "/campaigns",
        body,
      },
      {
        onSuccess: (data) =>
          onClose
            ? onClose()
            : navigate(
                recurring
                  ? `/recurring-campaigns/${campaign?.id || data.id}`
                  : `/campaigns/${campaign?.id || data.id}`,
              ),
      },
    );
  };
  return (
    <form
      ref={dialog}
      className={`panel feature-form campaign-form${onClose ? " campaign-dialog" : ""}`}
      role={onClose ? "dialog" : undefined}
      aria-modal={onClose ? "true" : undefined}
      aria-labelledby={onClose ? "campaign-create-title" : undefined}
      onKeyDown={onClose ? onDialogKey : undefined}
      onSubmit={submit}
    >
      <div className="leads-dialog-head campaign-dialog-head">
        <h2 id={onClose ? "campaign-create-title" : undefined}>
          {campaign ? "Edit" : "Create"}{" "}
          {recurring ? "recurring campaign" : "campaign"}
        </h2>
        {onClose && (
          <button
            ref={closeButton}
            type="button"
            className="button"
            aria-label="Close create campaign"
            onClick={onClose}
          >
            Ã—
          </button>
        )}
      </div>
      <div className="campaign-form-body">
        <div className="campaign-field-row">
          <Field
            label="Campaign name"
            value={name}
            onChange={setName}
            required
          />
          <State query={segments}>
            <Select
              label="Audience segment"
              value={segment}
              onChange={setSegment}
              options={[
                ["", "Choose segment"],
                ...(segments.data?.segments
                  .filter((s) => s.status === "active")
                  .map(
                    (s) => [String(s.id), String(s.name)] as [string, string],
                  ) || []),
              ]}
            />
          </State>
        </div>
        <TemplatePicker
          value={template}
          onChange={(v) => {
            setTemplate(v);
            setMap({});
          }}
          map={map}
          onMap={setMap}
        />
        <Field
          label="Relevance topic (optional)"
          value={topic}
          onChange={setTopic}
        />
        {recurring && (
          <>
            <div className="campaign-field-row">
              <Field
                label="Daily time"
                value={dailyTime}
                onChange={setDailyTime}
                type="time"
                required
              />
              <Field
                label="IANA timezone"
                value={timezone}
                onChange={setTimezone}
                required
              />
            </div>
            <Field
              label="Daily recipient ceiling"
              value={target}
              onChange={setTarget}
              type="number"
              required
              min="1"
            />
            <div className="campaign-field-row">
              <Field
                label="Start date (optional)"
                value={startDate}
                onChange={setStartDate}
                type="date"
              />
              <Field
                label="End date (optional)"
                value={endDate}
                onChange={setEndDate}
                type="date"
              />
            </div>
            {startDate && endDate && endDate < startDate && (
              <p className="alert" role="alert">
                End date must follow start date.
              </p>
            )}
            <p>
              Configured target is a ceiling. Eligibility, capacity, accepted
              sends, and delivery are separate outcomes.
            </p>
          </>
        )}
        {template && !templateReady && (
          <p className="alert">
            Select an approved marketing template and map every required body
            parameter.
          </p>
        )}
        <Notice action={action} />
      </div>
      <div className="campaign-form-footer">
        {onClose && (
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
        )}
        <button
          className="button primary"
          disabled={
            action.isPending ||
            !name.trim() ||
            !uuid.test(segment) ||
            !uuid.test(template) ||
            !templateReady ||
            (recurring && !!endDate && !!startDate && endDate < startDate)
          }
        >
          {recurring ? "Save configuration" : "Save draft"}
        </button>
      </div>
    </form>
  );
}
export function CampaignsPage() {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const openedOnce = useRef(false);
  useEffect(() => {
    if (createOpen) openedOnce.current = true;
    else if (openedOnce.current) createButton.current?.focus();
  }, [createOpen]);
  const { scope, setScope, ready: scopeReady } = useEvidenceScope();
  const list = useList<Campaign>("/campaigns", { page, pageSize: 25 });
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const templates = useRecord<{ templates: Template[] }>(
    "/whatsapp/templates/stored",
  );
  const segmentNames = campaignEntityNames(segments.data?.segments);
  const templateNames = campaignEntityNames(templates.data?.templates);
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 90);
  const analytics = useRecord<{ items: Row[] }>(
    "/analytics/campaigns",
    scopeReady,
    {
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
      timezone: "UTC",
      scope,
      page: 1,
      pageSize: 100,
    },
  );
  const byId = new Map(
    (analytics.data?.items || []).map((item) => [String(item.id), item]),
  );
  return (
    <>
      <Heading
        title="Campaigns"
        description="Approved template outreach and actual dispatch outcomes"
        action={
          <button
            ref={createButton}
            type="button"
            className="button primary"
            onClick={() => setCreateOpen(true)}
          >
            Create campaign
          </button>
        }
      />
      <section className="panel">
        <div className="filter-row">
          <Select
            label="Send mode"
            value={scope}
            onChange={setScope}
            options={[
              ["mock", "Simulated mock"],
              ["live", "Live evidence"],
            ]}
          />
          <p>
            Lifetime outcomes for campaigns created in the last 90 days; older
            campaign metrics are available in detail.
          </p>
        </div>
        {analytics.isError && (
          <p className="alert" role="alert">
            Campaign metrics unavailable: {analytics.error.message}
          </p>
        )}
        <State query={list}>
          {list.data?.items.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Campaign</th>
                    <th>Status</th>
                    <th>Segment</th>
                    <th>Template</th>
                    <th>Scheduled</th>
                    <th>Recipients</th>
                    <th>Accepted</th>
                    <th>Delivered</th>
                    <th>Uncertain</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/campaigns/${c.id}`}>{c.name}</Link>
                      </td>
                      <td>
                        <Badge>{c.status}</Badge>
                      </td>
                      <td>
                        {campaignEntityLabel(
                          segmentNames,
                          c.segment_id,
                          "segment",
                        )}
                      </td>
                      <td>
                        {campaignEntityLabel(
                          templateNames,
                          c.template_id,
                          "template",
                        )}
                      </td>
                      <td>{date(c.scheduled_at)}</td>
                      <td>{string(byId.get(c.id)?.recipient_count)}</td>
                      <td>{string(byId.get(c.id)?.accepted)}</td>
                      <td>{string(byId.get(c.id)?.delivered)}</td>
                      <td>{string(byId.get(c.id)?.uncertain)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No campaigns.</p>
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
            <CampaignForm onClose={() => setCreateOpen(false)} />
          </div>,
          document.body,
        )}
    </>
  );
}
export function CampaignCreatePage() {
  return (
    <>
      <Heading
        title="Create campaign"
        description="Choose an audience and approved template"
      />
      <CampaignForm />
    </>
  );
}
export function CampaignPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const detail = useRecord<Campaign>(`/campaigns/${id}`);
  const preview = useRecord<Row>(`/campaigns/${id}/dry-run`);
  const { scope, setScope, ready: scopeReady } = useEvidenceScope();
  const [reportDays, setReportDays] = useState(90);
  const reportEnd = new Date();
  reportEnd.setUTCHours(0, 0, 0, 0);
  reportEnd.setUTCDate(reportEnd.getUTCDate() + 1);
  const reportStart = new Date(reportEnd);
  reportStart.setUTCDate(reportStart.getUTCDate() - reportDays);
  const createdAt = Date.parse(String(detail.data?.created_at || ""));
  if (Number.isFinite(createdAt) && createdAt < reportStart.getTime()) {
    reportStart.setTime(createdAt);
    reportStart.setUTCHours(0, 0, 0, 0);
    reportEnd.setTime(reportStart.getTime());
    reportEnd.setUTCDate(reportEnd.getUTCDate() + reportDays);
  }
  const analytics = useRecord<{ campaign: Row }>(
    `/analytics/campaigns/${id}`,
    scopeReady,
    {
      start: reportStart.toISOString().slice(0, 10),
      end: reportEnd.toISOString().slice(0, 10),
      timezone: "UTC",
      scope,
    },
  );
  const metrics = analytics.data?.campaign;
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const templates = useRecord<{ templates: Row[] }>(
    "/whatsapp/templates/stored",
  );
  const segmentNames = campaignEntityNames(segments.data?.segments);
  const templateNames = campaignEntityNames(templates.data?.templates);
  const [page, setPage] = useState(1);
  const token = useApi();
  const recipients = useQuery({
    queryKey: [`/campaigns/${id}/recipients`, { page, pageSize: 25 }],
    queryFn: async ({ signal }) =>
      parseRecipientPage(
        await apiGet<unknown>(
          `/campaigns/${id}/recipients`,
          token,
          { page, pageSize: 25 },
          signal,
        ),
      ),
  });
  const [scheduledAt, setScheduledAt] = useState("");
  const [edit, setEdit] = useState(false);
  const action = useAction([
    "/campaigns",
    `/campaigns/${id}`,
    `/campaigns/${id}/recipients`,
    `/campaigns/${id}/dry-run`,
    `/analytics/campaigns/${id}`,
  ]);
  const run = (suffix: string, body?: Row) => {
    if (!action.isPending)
      action.mutate({
        method: "POST",
        path: `/campaigns/${id}/${suffix}`,
        body,
      });
  };
  return (
    <div className="campaign-detail">
      <header className="campaign-detail-header">
        <div>
          <Link className="button campaign-back" to="/campaigns">
            â† Back to Campaigns
          </Link>
          <div className="campaign-title-row">
            <h1>{detail.data?.name || "Campaign"}</h1>
            {detail.data && <Badge>{string(detail.data.status)}</Badge>}
          </div>
          <p>Scheduled {date(detail.data?.scheduled_at)}</p>
        </div>
      </header>
      <State query={detail}>
        <div className="campaign-detail-grid">
          <section className="panel">
            <h2>Campaign summary</h2>
            <dl className="campaign-summary">
              <dt>Segment</dt>
              <dd>
                <Link to="/segments">
                  {campaignEntityLabel(
                    segmentNames,
                    detail.data?.segment_id || "",
                    "segment",
                  )}
                </Link>
              </dd>
              <dt>Template</dt>
              <dd>
                {campaignEntityLabel(
                  templateNames,
                  detail.data?.template_id || "",
                  "template",
                )}
              </dd>
              <dt>Relevance topic</dt>
              <dd>{string(detail.data?.relevance_topic)}</dd>
            </dl>
            <details className="campaign-diagnostics">
              <summary>Diagnostic IDs</summary>
              <p>
                Campaign: <code>{id}</code>
              </p>
              <p>
                Segment: <code>{detail.data?.segment_id}</code>
              </p>
              <p>
                Template: <code>{detail.data?.template_id}</code>
              </p>
            </details>
            <div className="head-actions">
              {detail.data?.status === "draft" && (
                <>
                  <button className="button" onClick={() => setEdit(!edit)}>
                    Edit draft
                  </button>
                  <Confirm
                    label="Delete draft"
                    disabled={action.isPending}
                    onConfirm={() =>
                      action.mutate(
                        { method: "DELETE", path: `/campaigns/${id}` },
                        { onSuccess: () => navigate("/campaigns") },
                      )
                    }
                  />
                </>
              )}
              {detail.data?.status === "scheduled" && (
                <Confirm
                  label="Pause campaign"
                  disabled={action.isPending}
                  onConfirm={() => run("pause")}
                />
              )}
              {detail.data?.status === "paused" && (
                <Confirm
                  label="Resume campaign"
                  disabled={action.isPending}
                  onConfirm={() => run("resume")}
                />
              )}
              {["scheduled", "paused"].includes(detail.data?.status || "") && (
                <Confirm
                  label="Cancel campaign"
                  disabled={action.isPending}
                  onConfirm={() => run("cancel")}
                />
              )}
            </div>
            <Notice action={action} />
          </section>
          <section className="panel campaign-eligibility">
            <h2>Current eligibility</h2>
            <p className="campaign-caption">
              Point-in-time estimate; dispatch rechecks policy. Completed
              campaign outcomes appear below.
            </p>
            <State query={preview}>
              <CampaignEligibility preview={preview.data} />
            </State>
            {detail.data?.status === "draft" && (
              <div className="feature-form">
                <Field
                  label="Schedule time"
                  value={scheduledAt}
                  onChange={setScheduledAt}
                  type="datetime-local"
                  min={localDateTimeMinimum()}
                />
                <Confirm
                  label="Schedule campaign"
                  disabled={
                    !scheduledAt ||
                    !futureLocalDate(scheduledAt) ||
                    action.isPending
                  }
                  onConfirm={() =>
                    run("schedule", {
                      scheduledAt: new Date(scheduledAt).toISOString(),
                    })
                  }
                />
              </div>
            )}
          </section>
          <section className="panel campaign-analytics">
            <h2>Campaign analytics</h2>
            <p className="campaign-caption">
              Creation cohort: {reportStart.toISOString().slice(0, 10)} to{" "}
              {reportEnd.toISOString().slice(0, 10)} UTC (end exclusive).
              Outcomes are observed through now. Historical outcomes are
              separate from the eligibility preview.
            </p>
            <div className="campaign-toolbar">
              <Select
                label="Reporting period"
                value={String(reportDays)}
                onChange={(value) => setReportDays(Number(value))}
                options={[
                  ["7", "7 days"],
                  ["30", "30 days"],
                  ["90", "90 days"],
                ]}
              />
              <Select
                label="Send mode"
                value={scope}
                onChange={setScope}
                options={[
                  ["mock", "Simulated mock"],
                  ["live", "Live evidence"],
                ]}
              />
            </div>
            <State query={analytics}>
              {metrics && (
                <div className="campaign-kpis">
                  {[
                    ["Targeted", "recipient_count"],
                    ["Accepted", "accepted"],
                    ["Delivered", "delivered"],
                    ["Read", "read_count"],
                    ["Responses", "responding_customers"],
                    ["Failed", "failed_recipients"],
                  ].map(([label, key]) => (
                    <div key={key}>
                      <span>{label}</span>
                      <strong>{string(metrics[key])}</strong>
                    </div>
                  ))}
                </div>
              )}
              {metrics && (
                <div className="campaign-analytics-secondary">
                  <h3>Additional outcomes</h3>
                  <div className="metric-list">
                    {[
                      ["Eligible now", "eligible"],
                      ["Pending", "pending"],
                      ["Deferred", "deferred"],
                      ["Suppressed", "suppressed"],
                      ["Reserved", "reserved"],
                      ["Uncertain", "uncertain"],
                    ].map(([label, key]) => (
                      <div key={key}>
                        <span>{label}</span>
                        <strong>{string(metrics[key])}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {metrics && (
                <div className="campaign-suppressions">
                  <h3>Historical suppression reasons</h3>
                  {Object.entries(
                    (metrics.suppression_reasons || {}) as Record<
                      string,
                      number
                    >,
                  ).length === 0 && <p>No suppression reasons recorded.</p>}
                  {Object.entries(
                    (metrics.suppression_reasons || {}) as Record<
                      string,
                      number
                    >,
                  ).map(([reason, total]) => (
                    <div className="campaign-suppression" key={reason}>
                      <span>{businessReason(reason)}</span>
                      <strong>{total}</strong>
                      <details>
                        <summary>Diagnostic code</summary>
                        <code>{reason}</code>
                      </details>
                    </div>
                  ))}
                </div>
              )}
            </State>
          </section>
        </div>
        {edit && detail.data?.status === "draft" && (
          <CampaignForm campaign={detail.data} />
        )}
        <section className="panel campaign-outcomes">
          <h2>Historical recipient outcomes</h2>
          <p>
            These records reflect the campaign snapshot and dispatch history.
            Current eligibility is shown in the preview above.
          </p>
          <State query={recipients}>
            {recipients.data?.items.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Recipient state</th>
                      <th>Outcome code</th>
                      <th>Message state</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recipients.data.items.map((r) => (
                      <tr key={string(r.id)}>
                        <td>
                          <RecipientCustomer id={r.customer_id} />
                        </td>
                        <td>
                          <Badge>{businessReason(r.status)}</Badge>
                        </td>
                        <td>
                          {businessReason(r.outcome_code)}
                          {r.outcome_code && (
                            <details>
                              <summary>Diagnostic code</summary>
                              <code>{r.outcome_code}</code>
                            </details>
                          )}
                        </td>
                        <td>
                          <Badge>
                            {businessReason((r.message as Row | null)?.status)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>
                {detail.data?.status === "draft"
                  ? "No recipient snapshot yet. Schedule the campaign to create one."
                  : "No recipients in this snapshot."}
              </p>
            )}
          </State>
          <Pager
            page={page}
            total={recipients.data?.total || 0}
            pageSize={25}
            onPage={setPage}
          />
        </section>
      </State>
    </div>
  );
}
export function RecurringPage() {
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const createButton = useRef<HTMLButtonElement>(null);
  const openedOnce = useRef(false);
  useEffect(() => {
    if (createOpen) openedOnce.current = true;
    else if (openedOnce.current) createButton.current?.focus();
  }, [createOpen]);
  const list = useList<Campaign>("/campaigns/recurring", {
    page,
    pageSize: 25,
  });
  return (
    <>
      <Heading
        title="Recurring campaigns"
        description="Daily configuration; worker execution remains authoritative"
        action={
          <button
            ref={createButton}
            type="button"
            className="button primary"
            onClick={() => setCreateOpen(true)}
          >
            New recurrence
          </button>
        }
      />
      <section className="panel">
        <State query={list}>
          {list.data?.items.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Daily time</th>
                    <th>Timezone</th>
                    <th>Target ceiling</th>
                    <th>Next execution</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/recurring-campaigns/${c.id}`}>
                          {c.name}
                        </Link>
                      </td>
                      <td>
                        <Badge>{c.status}</Badge>
                      </td>
                      <td>{string(c.daily_time)}</td>
                      <td>{string(c.timezone)}</td>
                      <td>{string(c.max_recipients)}</td>
                      <td>
                        {recurrenceDate(c.next_run_at, c.timezone)}{" "}
                        {string(c.timezone)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No recurring campaigns.</p>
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
            <CampaignForm recurring onClose={() => setCreateOpen(false)} />
          </div>,
          document.body,
        )}
    </>
  );
}
export function RecurringCreatePage() {
  return (
    <>
      <Heading title="Create recurring campaign" />
      <CampaignForm recurring />
    </>
  );
}
export function RecurringDetailPage() {
  const { id } = useParams();
  const detail = useRecord<Campaign>(`/campaigns/recurring/${id}`);
  const segments = useRecord<{ segments: Row[] }>("/segments");
  const templates = useRecord<{ templates: Row[] }>(
    "/whatsapp/templates/stored",
  );
  const segmentNames = campaignEntityNames(segments.data?.segments);
  const templateNames = campaignEntityNames(templates.data?.templates);
  const [page, setPage] = useState(1);
  const [edit, setEdit] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const editedOnce = useRef(false);
  useEffect(() => {
    if (edit) editedOnce.current = true;
    else if (editedOnce.current) editButton.current?.focus();
  }, [edit]);
  const occurrences = useList<Row>(`/campaigns/recurring/${id}/occurrences`, {
    page,
    pageSize: 25,
  });
  const action = useAction([
    "/campaigns/recurring",
    `/campaigns/recurring/${id}`,
  ]);
  const change = (status: string) =>
    action.mutate({
      method: "POST",
      path: `/campaigns/recurring/${id}/${status}`,
      body: { expectedVersion: Number(detail.data?.version) },
    });
  const timezone = detail.data?.timezone;
  return (
    <div className="campaign-detail recurring-detail">
      <header className="campaign-detail-header recurring-detail-header">
        <div>
          <Link className="button campaign-back" to="/recurring-campaigns">
            ← Back to Recurring Campaigns
          </Link>
          <div className="campaign-title-row">
            <h1>{detail.data?.name || "Recurring campaign"}</h1>
            {detail.data && <Badge>{string(detail.data.status)}</Badge>}
          </div>
        </div>
        <div className="head-actions recurring-detail-actions">
          {detail.data?.status !== "disabled" && (
            <button
              ref={editButton}
              className="button"
              onClick={() => setEdit(true)}
            >
              Edit
            </button>
          )}
          {detail.data?.status === "active" && (
            <Confirm
              label="Pause recurrence"
              disabled={action.isPending}
              onConfirm={() => change("pause")}
            />
          )}
          {detail.data?.status === "paused" && (
            <Confirm
              label="Resume recurrence"
              disabled={action.isPending}
              onConfirm={() => change("resume")}
            />
          )}
          {detail.data?.status !== "disabled" && (
            <span className="recurring-disable">
              <Confirm
                label="Disable recurrence"
                disabled={action.isPending}
                onConfirm={() => change("disable")}
              />
            </span>
          )}
        </div>
      </header>
      <State query={detail}>
        <Notice action={action} />
        <section className="panel recurring-summary-panel">
          <h2>Schedule at a glance</h2>
          <div className="recurring-summary-cards">
            <div>
              <span>Daily target ceiling</span>
              <strong>{string(detail.data?.max_recipients)}</strong>
              <small>
                Maximum selected; delivery depends on eligibility and dispatch.
              </small>
            </div>
            <div>
              <span>Daily execution time</span>
              <strong>{string(detail.data?.daily_time)}</strong>
              <small>{string(timezone)}</small>
            </div>
            <div>
              <span>Next scheduled execution</span>
              <strong>
                {detail.data?.status === "active"
                  ? recurrenceDate(detail.data?.next_run_at, timezone)
                  : "Not scheduled"}
              </strong>
              <small>
                {detail.data?.status === "paused"
                  ? "Paused — automatic execution is off"
                  : detail.data?.status === "disabled"
                    ? "Disabled — automatic execution is off"
                    : string(timezone)}
              </small>
            </div>
            <div>
              <span>Last actual execution</span>
              <strong>
                {recurrenceDate(detail.data?.last_run_at, timezone)}
              </strong>
              <small>{string(timezone)}</small>
            </div>
          </div>
        </section>
        <section className="panel recurring-configuration">
          <h2>Configuration</h2>
          <dl className="campaign-summary">
            <dt>Audience segment</dt>
            <dd>
              {campaignEntityLabel(
                segmentNames,
                detail.data?.segment_id || "",
                "segment",
              )}
            </dd>
            <dt>WhatsApp template</dt>
            <dd>
              {campaignEntityLabel(
                templateNames,
                detail.data?.template_id || "",
                "template",
              )}
            </dd>
            <dt>Relevance topic</dt>
            <dd>{string(detail.data?.relevance_topic)}</dd>
            <dt>Start date</dt>
            <dd>{string(detail.data?.start_date)}</dd>
            <dt>End date</dt>
            <dd>{string(detail.data?.end_date)}</dd>
          </dl>
          <details className="campaign-diagnostics">
            <summary>Technical details</summary>
            <p>Version: {string(detail.data?.version)}</p>
            <p>
              Recurrence: <code>{id}</code>
            </p>
            <p>
              Segment: <code>{detail.data?.segment_id}</code>
            </p>
            <p>
              Template: <code>{detail.data?.template_id}</code>
            </p>
          </details>
        </section>
        {edit &&
          detail.data &&
          createPortal(
            <div
              className="dialog-backdrop leads-dialog-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setEdit(false);
              }}
            >
              <CampaignForm
                campaign={detail.data}
                recurring
                onClose={() => setEdit(false)}
              />
            </div>,
            document.body,
          )}
        <section className="panel recurring-history">
          <h2>Execution history</h2>
          <p className="campaign-caption">Times shown in {string(timezone)}.</p>
          <State query={occurrences}>
            {occurrences.data?.items.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Generated campaign</th>
                      <th>Scheduled time</th>
                      <th>Started at</th>
                      <th>Completed at</th>
                      <th>Status</th>
                      <th>Outcome / reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {occurrences.data.items.map((o) => (
                      <tr key={string(o.id)}>
                        <td>
                          <Link
                            to={`/campaigns/${string(o.campaign_id || o.id)}`}
                          >
                            {string(o.name)}
                          </Link>
                        </td>
                        <td>{recurrenceDate(o.scheduled_at, timezone)}</td>
                        <td>{recurrenceDate(o.started_at, timezone)}</td>
                        <td>{recurrenceDate(o.finished_at, timezone)}</td>
                        <td>
                          <Badge>{string(o.status)}</Badge>
                        </td>
                        <td>
                          {o.recurrence_outcome_code
                            ? businessReason(o.recurrence_outcome_code)
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="recurring-empty">
                No executions recorded yet. Generated campaigns will appear here
                after a scheduled run.
              </p>
            )}
          </State>
          {(occurrences.data?.total || 0) > 25 && (
            <Pager
              page={page}
              total={occurrences.data?.total || 0}
              pageSize={25}
              onPage={setPage}
            />
          )}
        </section>
      </State>
    </div>
  );
}
