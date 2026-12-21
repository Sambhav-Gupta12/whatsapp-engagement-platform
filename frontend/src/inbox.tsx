import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { apiRequest, ApiError } from "./api";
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
  Badge,
  Notice,
  Field,
  date,
  string,
  uuid,
  type Row,
} from "./feature-core";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { manualReplyAvailability, messageStatusLabel } from "./feature-rules";
import { messageContent } from "./message-content";
import { AiResult } from "./ai-result";
import { EntitySelector } from "./entity-selector";
import { engagementDisplay } from "./engagement-display";
import {
  EngagementDecisionControls,
  MemoryRefreshControl,
  processEngagementDecision,
  refreshEngagementMemory,
} from "./inbox-engagement-actions";

type Conversation = Row & {
  id: string;
  customer_id: string;
  version: number;
  status: string;
  automation_mode: string;
  assigned_to: string | null;
  unread_count: number;
  customers?: { display_name: string; phone_e164: string };
};
type Message = Row & {
  id: string;
  direction: string;
  body: unknown;
  message_type: string;
  status: string;
  created_at: string;
  rendered_content: unknown;
  template_snapshot?: unknown;
  rendering_status: string | null;
  sender_origin: string | null;
};
export function InboxPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [mode, setMode] = useState(searchParams.get("automationMode") || "");
  const [assigned, setAssigned] = useState("");
  const [customer, setCustomer] = useState(
    searchParams.get("customerId") || "",
  );
  const [unread, setUnread] = useState(
    searchParams.get("unreadOnly") === "true",
  );
  const [filterReset, setFilterReset] = useState(0);
  const [mobileView, setMobileView] = useState<
    "list" | "conversation" | "context"
  >(id ? "conversation" : "list");
  const params: Record<string, string | number> = {
    page,
    pageSize: 25,
    ...(status && { status }),
    ...(mode && { automationMode: mode }),
    ...((uuid.test(assigned) || assigned === "unassigned") && {
      assignedTo: assigned,
    }),
    ...(uuid.test(customer) && { customerId: customer }),
    ...(unread && { unreadOnly: "true" }),
  };
  const list = useList<Conversation>("/conversations", params, true, 5000);
  const active = id || list.data?.items[0]?.id;
  return (
    <div className="inbox-page">
      <Heading title="Inbox" description="Conversations and customer context" />
      <div className="filter-row inbox-filters">
        <Select
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ["open", "Open"],
            ["closed", "Closed"],
          ]}
        />
        <Select
          label="Automation"
          value={mode}
          onChange={(v) => {
            setMode(v);
            setPage(1);
          }}
          options={[
            ["", "All"],
            ["auto", "Automation"],
            ["human", "Human"],
          ]}
        />
        <EntitySelector
          key={`staff-${filterReset}`}
          kind="staff"
          label="Assigned staff"
          value={assigned}
          onChange={setAssigned}
          optional
          popover
        />
        <EntitySelector
          key={`customer-${filterReset}`}
          kind="customer"
          label="Customer"
          value={customer}
          onChange={setCustomer}
          optional
          popover
        />
        <label className="field checkbox">
          <input
            type="checkbox"
            checked={unread}
            onChange={(e) => {
              setUnread(e.target.checked);
              setPage(1);
            }}
          />
          Unread only
        </label>
        <button
          type="button"
          className="button inbox-clear-filters"
          onClick={() => {
            setStatus("");
            setMode("");
            setAssigned("");
            setCustomer("");
            setUnread(false);
            setPage(1);
            setFilterReset((previous) => previous + 1);
          }}
        >
          Clear filters
        </button>
      </div>
      <div
        className="inbox-mobile-tabs"
        role="tablist"
        aria-label="Inbox views"
      >
        {(["list", "conversation", "context"] as const).map((v) => (
          <button
            key={v}
            className="button"
            role="tab"
            aria-selected={mobileView === v}
            onClick={() => setMobileView(v)}
          >
            {v}
          </button>
        ))}
      </div>
      <div className="inbox-grid">
        <section
          className={`panel inbox-list mobile-${mobileView}`}
          aria-label="Conversation list"
        >
          <h2>Conversations</h2>
          <State query={list}>
            {list.data?.items.length ? (
              list.data.items.map((c) => (
                <Link
                  className={`conversation-item ${active === c.id ? "selected" : ""}`}
                  key={c.id}
                  to={`/inbox/${c.id}`}
                  onClick={() => setMobileView("conversation")}
                >
                  <strong>
                    {c.customers?.display_name ||
                      c.customers?.phone_e164 ||
                      c.customer_id}
                  </strong>
                  <span>
                    <Badge>{c.status}</Badge>{" "}
                    {c.unread_count > 0 && <b>{c.unread_count} unread</b>}
                  </span>
                  <small>
                    {string(c.automation_mode)} ·{" "}
                    {c.assigned_to ? "Assigned" : "Unassigned"} ·{" "}
                    {date(c.last_message_at)}
                  </small>
                </Link>
              ))
            ) : (
              <p>No conversations match these filters.</p>
            )}
          </State>
          <Pager
            page={page}
            total={list.data?.total || 0}
            pageSize={25}
            onPage={setPage}
          />
        </section>
        {active ? (
          <ConversationWorkspace
            id={active}
            view={mobileView}
            onView={setMobileView}
          />
        ) : (
          <div className="panel">Select a conversation.</div>
        )}
      </div>
    </div>
  );
}
function ConversationWorkspace({
  id,
  view,
  onView,
}: {
  id: string;
  view: string;
  onView: (view: "list" | "conversation" | "context") => void;
}) {
  const { staff } = useAuth();
  const detail = useRecord<Conversation>(
    `/conversations/${id}`,
    true,
    undefined,
    4000,
  );
  const customerId = detail.data?.customer_id;
  const customer = useRecord<{ customer: Row }>(
    `/customers/${customerId}`,
    !!customerId,
    undefined,
    15000,
  );
  const restrictions = useRecord<{ restrictions: Row[] }>(
    `/customers/${customerId}/marketing-restrictions`,
    !!customerId,
    undefined,
    15000,
  );
  const memories = useRecord<Row[]>(
    `/engagement/customers/${customerId}/memories`,
    !!customerId,
    undefined,
    15000,
  );
  const leads = useList<Row>(
    "/leads",
    { page: 1, pageSize: 10, ...(customerId && { customerId }) },
    !!customerId,
    15000,
  );
  const decisions = useRecord<Row[]>(
    `/engagement/conversations/${id}/decisions`,
    true,
    undefined,
    15000,
  );
  const [page, setPage] = useState(1);
  const messages = useList<Message>(
    `/conversations/${id}/messages`,
    {
      page,
      pageSize: 30,
    },
    true,
    4000,
  );
  const latestMessages = useList<Message>(
    `/conversations/${id}/messages`,
    { page: 1, pageSize: 30 },
    true,
    4000,
  );
  const historyRef = useRef<HTMLDivElement>(null);
  const nearLatest = useRef(true);
  const lastNewest = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const element = historyRef.current;
    const newest = messages.data?.items[0]?.id;
    if (!element || !newest || page !== 1) return;
    if (
      lastNewest.current &&
      lastNewest.current !== newest &&
      nearLatest.current
    )
      element.scrollTop = element.scrollHeight;
    lastNewest.current = newest;
  }, [messages.data, page]);
  const action = useAction([
    `/conversations/${id}`,
    "/conversations",
    `/conversations/${id}/messages`,
    `/engagement/conversations/${id}/decisions`,
  ]);
  const [reason, setReason] = useState("");
  const [summary, setSummary] = useState("");
  const [assignee, setAssignee] = useState("");
  const [draft, setDraft] = useState("");
  const [ai, setAi] = useState<Row | null>(null);
  const [aiSourceId, setAiSourceId] = useState<string | null>(null);
  const [processedSourceId, setProcessedSourceId] = useState<string | null>(null);
  const [aiError, setAiError] = useState("");
  const token = useApi();
  const cache = useQueryClient();
  const sendKey = useRef(crypto.randomUUID());
  const reply = useMutation({
    mutationFn: () =>
      apiRequest<Row>(
        "POST",
        `/conversations/${id}/replies`,
        token,
        { body: draft.trim() },
        { idempotencyKey: sendKey.current },
      ),
    retry: false,
    onSuccess: (result) => {
      if (result.outcome !== "uncertain" && result.duplicate !== true) {
        setDraft("");
        sendKey.current = crypto.randomUUID();
      }
      void cache.invalidateQueries({
        queryKey: [`/conversations/${id}/messages`],
      });
      void cache.invalidateQueries({ queryKey: ["/conversations"] });
    },
  });
  const aiAction = useMutation({
    mutationFn: (kind: string) =>
      apiRequest<Row>("POST", `/ai/conversations/${id}/${kind}`, token, {}),
    onSuccess: (result, _kind, sourceId) => {
      setAi(result);
      setAiSourceId(sourceId ?? null);
      setAiError("");
    },
    onError: (error) => setAiError(error.message),
    onMutate: () => latestMessages.data?.items.find((m) => m.direction === "inbound")?.id,
    retry: false,
  });
  const memoryRefresh = useMutation({
    mutationFn: () => refreshEngagementMemory(id, token),
    onSuccess: () => {
      void cache.invalidateQueries({
        queryKey: [`/engagement/customers/${customerId}/memories`],
      });
    },
    retry: false,
  });
  const decisionProcess = useMutation({
    mutationFn: () => processEngagementDecision(id, token),
    onMutate: () => latestMessages.data?.items.find((m) => m.direction === "inbound")?.id,
    onSuccess: (_result, _variables, sourceId) => {
      setProcessedSourceId(sourceId ?? null);
      void cache.invalidateQueries({
        queryKey: [`/engagement/conversations/${id}/decisions`],
      });
      void cache.invalidateQueries({ queryKey: [`/conversations/${id}`] });
      void cache.invalidateQueries({
        queryKey: [`/conversations/${id}/messages`],
      });
      void cache.invalidateQueries({
        queryKey: [`/engagement/customers/${customerId}/memories`],
      });
    },
    retry: false,
  });
  const latestInbound = messages.data?.items
    .filter((m) => m.direction === "inbound")
    .map((m) =>
      new Date(String(m.provider_occurred_at || m.created_at)).getTime(),
    )
    .sort((a, b) => b - a)[0];
  const latestInboundMessage = latestMessages.data?.items.find((m) => m.direction === "inbound");
  const display = engagementDisplay(latestInboundMessage?.id, decisions.data, aiSourceId);
  const latestDecision = display.current;
  const advisoryIsCurrent = ai && display.advisoryCurrent;
  const currentCustomer = customer.data?.customer;
  const consent = currentCustomer?.consent_status;
  const canManage =
    staff?.role === "admin" || detail.data?.assigned_to === staff?.userId;
  const availability = manualReplyAvailability({
    open: detail.data?.status === "open",
    admin: staff?.role === "admin",
    assigned: !!staff?.userId && detail.data?.assigned_to === staff.userId,
    consent: String(consent || "unknown"),
    latestInboundAt: latestInbound,
    now: Date.now(),
  });
  const windowOpen =
    !!latestInbound &&
    Date.now() - latestInbound < 24 * 60 * 60 * 1000 &&
    Date.now() >= latestInbound;
  const canReply = availability.allowed;
  const mutate = (method: "POST" | "PATCH", suffix: string, body: Row = {}) => {
    if (!detail.data || action.isPending) return;
    action.mutate({
      method,
      path: `/conversations/${id}/${suffix}`,
      body: { expectedVersion: detail.data.version, ...body },
    });
  };
  const submitReply = (event: FormEvent) => {
    event.preventDefault();
    if (canReply && draft.trim() && !reply.isPending) reply.mutate();
  };
  return (
    <>
      <section
        className={`panel message-pane mobile-${view}`}
        aria-label="Message history"
      >
        <State query={detail}>
          <div className="section-heading">
            <div>
              <h2>
                {string(
                  currentCustomer?.display_name ||
                    currentCustomer?.phone_e164 ||
                    customerId,
                )}
              </h2>
              <p>
                <Badge>{detail.data?.status}</Badge> ·{" "}
                {string(detail.data?.automation_mode)} ·{" "}
                {detail.data?.assigned_to ? "Assigned" : "Unassigned"}
              </p>
            </div>
            <button className="button" onClick={() => onView("context")}>
              Customer context
            </button>
          </div>
          <div className="head-actions compact-actions">
            <button
              className="button"
              disabled={
                action.isPending || !canManage || !detail.data?.unread_count
              }
              onClick={() => mutate("POST", "read")}
            >
              Mark read
            </button>
            <button
              className="button"
              disabled={action.isPending || !canManage}
              onClick={() =>
                mutate("PATCH", "status", {
                  status: detail.data?.status === "open" ? "closed" : "open",
                })
              }
            >
              {detail.data?.status === "open" ? "Close" : "Reopen"}
            </button>
            {detail.data?.automation_mode === "human" ? (
              <button
                className="button"
                disabled={action.isPending || !canManage}
                onClick={() => mutate("POST", "return-to-automation")}
              >
                Return to automation
              </button>
            ) : (
              <button
                className="button"
                disabled={
                  action.isPending ||
                  !canManage ||
                  !reason.trim() ||
                  !summary.trim()
                }
                onClick={() => mutate("POST", "takeover", { reason, summary })}
              >
                Human takeover
              </button>
            )}
          </div>
          {detail.data?.automation_mode !== "human" && (
            <div className="form-inline">
              <Field
                label="Takeover reason"
                value={reason}
                onChange={setReason}
              />
              <Field
                label="Handoff summary"
                value={summary}
                onChange={setSummary}
              />
            </div>
          )}
          <Notice action={action} />
          <div
            className="messages"
            ref={historyRef}
            onScroll={(event) => {
              const element = event.currentTarget;
              nearLatest.current =
                element.scrollHeight -
                  element.scrollTop -
                  element.clientHeight <
                100;
            }}
          >
            <State query={messages}>
              {messages.data?.items.length ? (
                [...messages.data.items].reverse().map((m) => (
                  <article
                    id={`message-${m.id}`}
                    key={m.id}
                    className={`message ${m.direction}`}
                  >
                    <small>
                      {m.direction === "inbound"
                        ? "Customer"
                        : string(m.sender_origin || m.sender_type)}{" "}
                      · {date(m.created_at)}
                    </small>
                    <p>{messageContent(m)}</p>
                    <Badge>
                      {messageStatusLabel(
                        String(m.status),
                        String(m.submission_outcome || ""),
                      )}
                    </Badge>
                  </article>
                ))
              ) : (
                <p>No messages yet.</p>
              )}
            </State>
          </div>
          <Pager
            page={page}
            total={messages.data?.total || 0}
            pageSize={30}
            onPage={setPage}
          />
          <form className="reply-form" onSubmit={submitReply}>
            <label className="field">
              Manual reply
              <textarea
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  sendKey.current = crypto.randomUUID();
                  reply.reset();
                }}
                rows={3}
                maxLength={4096}
              />
            </label>
            <p>{availability.reason}</p>
            <button
              className="button primary"
              disabled={
                !canReply ||
                !draft.trim() ||
                reply.isPending ||
                reply.data?.outcome === "uncertain" ||
                reply.data?.duplicate === true
              }
            >
              {reply.isPending ? "Submitting…" : "Send reply"}
            </button>
            {reply.isError && (
              <p className="alert" role="alert">
                {reply.error instanceof ApiError && reply.error.code}{" "}
                {reply.error.message}. Keep this draft and retry with the same
                submission key if appropriate.
              </p>
            )}
            {reply.data?.outcome === "uncertain" && (
              <p className="alert">
                Outcome uncertain. Verify provider status before any new
                message.
              </p>
            )}
            {reply.data?.duplicate === true && (
              <p className="alert">
                This submission was already recorded. Check message history
                before composing another reply.
              </p>
            )}
            {reply.isSuccess &&
              reply.data?.outcome !== "uncertain" &&
              reply.data?.duplicate !== true && (
                <p className="success-note">
                  Accepted by the provider; delivery is tracked separately.
                </p>
              )}
          </form>
        </State>
      </section>
      <aside
        className={`panel context-pane mobile-${view}`}
        aria-label="Customer intelligence"
      >
        <h2>Customer intelligence</h2>
        <Link
          className="button primary context-profile-link"
          to={`/customers/${customerId}`}
        >
          Open customer profile
        </Link>
        <h3>Related leads</h3>
        <State query={leads}>
          {leads.data?.items.length ? (
            leads.data.items.map((l) => (
              <p key={string(l.id)}>
                <Link to={`/leads/${l.id}`}>{string(l.status)} lead</Link>
              </p>
            ))
          ) : (
            <p>No associated leads.</p>
          )}
        </State>
        <div className="context-facts">
          <p>
            <strong>Consent</strong>{" "}
            <span>
              <Badge>{string(consent)}</Badge>
            </span>
          </p>
          <p>
            <strong>Service window</strong>{" "}
            <span>
              {windowOpen
                ? "Open based on latest loaded inbound message"
                : "Closed or unverified"}
            </span>
          </p>
          <p>
            <strong>Automation</strong>{" "}
            <span>{string(detail.data?.automation_mode)}</span>
          </p>
        </div>
        <h3>Marketing restrictions</h3>
        <State query={restrictions}>
          {restrictions.data?.restrictions.length ? (
            restrictions.data.restrictions.map((r) => (
              <p key={string(r.id)}>
                {string(r.kind || r.restriction_type)} · {string(r.status)}
              </p>
            ))
          ) : (
            <p>No restrictions returned.</p>
          )}
        </State>
        {staff?.role === "admin" && (
          <>
            <h3>Assignment</h3>
            <EntitySelector
              kind="staff"
              label="Assign to staff"
              value={assignee}
              onChange={setAssignee}
            />
            <button
              className="button"
              disabled={action.isPending || !/^[0-9a-f-]{36}$/i.test(assignee)}
              onClick={() =>
                mutate("POST", "assignment", { assigneeId: assignee })
              }
            >
              Assign
            </button>
          </>
        )}
        <h3>AI assistance</h3>
        <p>Suggestions are advisory and never send a message.</p>
        <div className="head-actions">
          {[
            ["draft-reply", "Draft reply"],
            ["classify", "Classify"],
            ["summary", "Summarize"],
            ["extract", "Extract"],
          ].map(([kind, label]) => (
            <button
              key={kind}
              className="button"
              disabled={aiAction.isPending}
              onClick={() => aiAction.mutate(kind)}
            >
              {label}
            </button>
          ))}
        </div>
        {aiAction.isPending && <p>Working…</p>}
        {aiError && (
          <p className="alert" role="alert">
            {aiError}
          </p>
        )}
        {ai && advisoryIsCurrent && (
          <div className="panel" aria-live="polite">
            <strong>Advisory AI result · human review required</strong>
            <AiResult result={ai} executed={typeof ai.action === "string"} />
            {typeof ai.draftText === "string" && (
              <button
                className="button"
                onClick={() => {
                  setDraft(ai.draftText as string);
                  sendKey.current = crypto.randomUUID();
                  reply.reset();
                  onView("conversation");
                }}
              >
                Copy draft to composer
              </button>
            )}
            {Array.isArray(ai.sources) && ai.sources.length > 0 && (
              <div>
                <h4>Verified knowledge sources</h4>
                {(ai.sources as Row[]).map((source) => (
                  <p key={string(source.id)}>
                    {string(source.title)} · version {string(source.version)} ·{" "}
                    {string(source.sourceReference)}{" "}
                    {staff?.role === "admin" && (
                      <Link to={`/knowledge/${source.id}`}>Article</Link>
                    )}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
        <h3>Current and historical memory</h3>
        <MemoryRefreshControl
          pending={memoryRefresh.isPending}
          error={memoryRefresh.error?.message}
          stored={memoryRefresh.data?.stored}
          onRefresh={() => memoryRefresh.mutate()}
        />
        <State query={memories}>
          {memories.data?.length ? (
            memories.data.map((m) => (
              <p key={string(m.id)}>
                <Badge>{string(m.status)}</Badge> {string(m.kind)}:{" "}
                {string(m.value)}{" "}
                {Array.from(
                  new Set(
                    [
                      m.source_message_id,
                      ...(Array.isArray(m.customer_memory_sources)
                        ? (m.customer_memory_sources as Row[]).map(
                            (source) => source.message_id,
                          )
                        : []),
                    ].filter(Boolean),
                  ),
                ).map((sourceId) => (
                  <a key={String(sourceId)} href={`#message-${sourceId}`}>
                    Evidence message {String(sourceId).slice(0, 8)}
                  </a>
                ))}
              </p>
            ))
          ) : (
            <p>No memory available.</p>
          )}
        </State>
        <h3>Engagement decisions</h3>
        <EngagementDecisionControls
          processing={decisionProcess.isPending}
          refreshing={decisions.isFetching}
          processingError={decisionProcess.error?.message}
          onProcess={() => decisionProcess.mutate()}
          onRefresh={() => void decisions.refetch()}
        />
        {decisionProcess.data && processedSourceId === latestInboundMessage?.id && (
          <div className="panel" aria-live="polite">
            <AiResult result={decisionProcess.data} executed />
          </div>
        )}
        <State query={decisions}>
          {latestInboundMessage && <p>Latest inbound: {string(latestInboundMessage.body)} · {date(latestInboundMessage.created_at)}</p>}
          {display.pending && <p>Decision pending or unavailable for the latest inbound message.</p>}
          {latestDecision && <p>Latest decision: <Badge>{string(latestDecision.action)}</Badge> · {date(latestDecision.created_at)}</p>}
          {decisions.data?.length ? (
            decisions.data.map((d) => (
              <p key={string(d.id)}>
                {d.source_message_id === latestInboundMessage?.id ? "Current" : "Historical"} · {string(d.action)} ·{" "}
                {string((d.reason_codes as string[] | undefined)?.join(", "))}
              </p>
            ))
          ) : (
            <p>No decisions yet.</p>
          )}
        </State>
      </aside>
    </>
  );
}
