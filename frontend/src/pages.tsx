import { useEvidenceScope } from "./evidence-scope";
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  Component,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Inbox,
  Users,
  Send,
  CalendarClock,
  ChartNoAxesCombined,
  BookOpen,
  Settings,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  CircleHelp,
  ListFilter,
  Sparkles,
  UserRoundPlus,
  CheckCheck,
  TrendingUp,
  ArrowUpRight,
  Clock3,
  ShieldAlert,
  Bot,
  Layers3,
  UserCircle2,
  Menu,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { apiGet, type Overview, type Trends, type Campaigns } from "./api";
import { useAuth } from "./auth";
const InboxPage = lazy(() =>
  import("./inbox").then((m) => ({ default: m.InboxPage })),
);
const CustomersPage = lazy(() =>
  import("./customers").then((m) => ({ default: m.CustomersPage })),
);
const CustomerPage = lazy(() =>
  import("./customers").then((m) => ({ default: m.CustomerPage })),
);
const SegmentsPage = lazy(() =>
  import("./customers").then((m) => ({ default: m.SegmentsPage })),
);
const CampaignsPage = lazy(() =>
  import("./campaigns").then((m) => ({ default: m.CampaignsPage })),
);
const CampaignCreatePage = lazy(() =>
  import("./campaigns").then((m) => ({ default: m.CampaignCreatePage })),
);
const CampaignPage = lazy(() =>
  import("./campaigns").then((m) => ({ default: m.CampaignPage })),
);
const RecurringPage = lazy(() =>
  import("./campaigns").then((m) => ({ default: m.RecurringPage })),
);
const RecurringCreatePage = lazy(() =>
  import("./campaigns").then((m) => ({ default: m.RecurringCreatePage })),
);
const RecurringDetailPage = lazy(() =>
  import("./campaigns").then((m) => ({ default: m.RecurringDetailPage })),
);
const LeadsPage = lazy(() =>
  import("./crm").then((m) => ({ default: m.LeadsPage })),
);
const LeadPage = lazy(() =>
  import("./crm").then((m) => ({ default: m.LeadPage })),
);
const FollowUpsPage = lazy(() =>
  import("./crm").then((m) => ({ default: m.FollowUpsPage })),
);
const AnalyticsPage = lazy(() =>
  import("./part3").then((m) => ({ default: m.AnalyticsPage })),
);
const KnowledgePage = lazy(() =>
  import("./part3").then((m) => ({ default: m.KnowledgePage })),
);
const KnowledgeEditor = lazy(() =>
  import("./part3").then((m) => ({ default: m.KnowledgeEditor })),
);
const OperationsPage = lazy(() =>
  import("./part3").then((m) => ({ default: m.OperationsPage })),
);
const SettingsPage = lazy(() =>
  import("./part3").then((m) => ({ default: m.SettingsPage })),
);
const DashboardChart = lazy(() => import("./dashboard-chart"));
const nav = [
  ["/", "Overview", LayoutDashboard, true],
  ["/inbox", "Inbox", Inbox, false],
  ["/customers", "Customers", Users, false],
  ["/segments", "Segments", ListFilter, false],
  ["/campaigns", "Campaigns", Send, true],
  ["/recurring-campaigns", "Recurring campaigns", CalendarClock, true],
  ["/leads", "Leads", TrendingUp, false],
  ["/follow-ups", "Follow-ups", Clock3, false],
  ["/analytics", "Analytics", ChartNoAxesCombined, true],
  ["/knowledge", "Knowledge base", BookOpen, true],
  ["/operations", "Operations", ShieldAlert, true],
  ["/settings", "Settings", Settings, true],
] as const;
const format = (value: number | null | undefined) =>
  value == null ? "—" : new Intl.NumberFormat("en-IN").format(value);
const rate = (value: number | null | undefined) =>
  value == null ? "—" : `${value.toFixed(1)}%`;
function Login() {
  const { signIn, session, staff, loading, error } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (session && staff) return <Navigate to="/" replace />;
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await signIn(email, password);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-stage stage">
      <section className="panel login-panel">
        <div>
          <Brand />
          <h1>Welcome back</h1>
          <p>
            Sign in with your authorized business staff credentials to access
            the WhatsApp engagement workspace.
          </p>
          {(message || error) && (
            <p className="alert" role="alert">
              {message || error}
            </p>
          )}
          <form onSubmit={submit}>
            <label>
              Work email
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <button className="button primary" disabled={busy || loading}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </form>
        </div>
        <small>Access is provisioned by your Operations Admin.</small>
      </section>
      <section className="panel login-visual">
        <span className="eyebrow">ENGAGE WORKSPACE</span>
        <h2>Every conversation, closer to a meaningful outcome.</h2>
        <p>
          Customer engagement, outreach and lead intelligence in one calm
          workspace.
        </p>
        <div className="visual-orb" aria-hidden="true" />
      </section>
    </main>
  );
}
function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">E</span>
      <span>
        <strong>ENGAGE</strong>
        <small>Workspace</small>
      </span>
    </Link>
  );
}
function SidebarLink({
  path,
  label,
  Icon,
  expanded,
  mobile,
  closeMobile,
}: {
  path: string;
  label: string;
  Icon: LucideIcon;
  expanded: boolean;
  mobile: boolean;
  closeMobile: () => void;
}) {
  const linkRef = useRef<HTMLAnchorElement>(null);
  const tooltipId = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [position, setPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const visible = !expanded && !mobile && (hovered || focused);

  useEffect(() => {
    if (!visible) return;
    const update = () => {
      const bounds = linkRef.current?.getBoundingClientRect();
      if (!bounds || bounds.bottom < 0 || bounds.top > window.innerHeight) {
        setPosition(null);
        return;
      }
      setPosition({
        left: Math.min(bounds.right + 14, window.innerWidth - 190),
        top: Math.max(
          18,
          Math.min(bounds.top + bounds.height / 2, window.innerHeight - 18),
        ),
      });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [visible]);

  return (
    <>
      <NavLink
        ref={linkRef}
        to={path}
        end={path === "/"}
        aria-label={expanded || mobile ? undefined : label}
        aria-describedby={visible && position ? tooltipId : undefined}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={() => {
          setHovered(false);
          closeMobile();
        }}
        className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
      >
        <Icon size={19} aria-hidden="true" />
        <span className="nav-label">{label}</span>
      </NavLink>
      {visible &&
        position &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            id={tooltipId}
            className="nav-tooltip-portal"
            role="tooltip"
            style={position}
          >
            {label}
          </span>,
          document.body,
        )}
    </>
  );
}
function Shell() {
  const { staff, signOut, session } = useAuth();
  const messagingMode = useQuery({
    queryKey: ["/config/messaging"],
    queryFn: () =>
      apiGet<{
        mode: "mock_demo" | "restricted_live_test" | "production_live";
      }>("/config/messaging", session!.access_token),
    enabled: !!session,
  });
  const modeLabel =
    messagingMode?.data?.mode === "mock_demo"
      ? "Mock / Demo"
      : messagingMode?.data?.mode === "restricted_live_test"
        ? "Restricted Live Test"
        : messagingMode?.data?.mode === "production_live"
          ? "Production Live"
          : "Mode unavailable";
  const [mobile, setMobile] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const location = useLocation();
  return (
    <div className={`app-wrap ${expanded ? "rail-expanded" : ""}`}>
      <header className="topbar glass">
        <Brand />
        <div className="top-actions">
          <span className="mode">{modeLabel}</span>
          <details className="profile">
            <summary aria-label="User profile menu">
              <span className="avatar">
                {(staff?.displayName || "P").slice(0, 1).toUpperCase()}
              </span>
              <span className="profile-name">
                {staff?.displayName || "Profile"}
              </span>
            </summary>
            <div className="profile-menu">
              <strong>{staff?.displayName || "Profile"}</strong>
              <span>{staff?.role} account</span>
              <button onClick={signOut}>
                <LogOut size={15} /> Log out
              </button>
            </div>
          </details>
          <button
            className="mobile-menu"
            aria-label="Toggle navigation"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <Menu />
          </button>
        </div>
      </header>
      <aside className={`rail glass ${mobile ? "open" : ""}`}>
        <button
          className="rail-toggle"
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={expanded}
          type="button"
        >
          {expanded ? (
            <PanelLeftClose size={18} />
          ) : (
            <PanelLeftOpen size={18} />
          )}
          {expanded && <span>Collapse</span>}
        </button>
        <nav aria-label="Main navigation">
          {nav
            .filter(([, , , admin]) => !admin || staff?.role === "admin")
            .map(([path, label, Icon]) => (
              <SidebarLink
                key={path}
                path={path}
                label={label}
                Icon={Icon}
                expanded={expanded}
                mobile={mobile}
                closeMobile={() => setMobile(false)}
              />
            ))}
        </nav>
      </aside>
      <main className="stage content" key={location.pathname}>
        <FeatureBoundary key={location.pathname}>
          <Suspense
            fallback={
              <div className="panel placeholder" role="status">
                Loading page…
              </div>
            }
          >
            <Routes>
              <Route
                path="/"
                element={
                  staff?.role === "admin" ? <Dashboard /> : <AgentHome />
                }
              />
              <Route
                path="/inbox"
                element={
                  <InboxBoundary>
                    <InboxPage />
                  </InboxBoundary>
                }
              />
              <Route
                path="/inbox/:id"
                element={
                  <InboxBoundary>
                    <InboxPage />
                  </InboxBoundary>
                }
              />
              <Route path="/customers" element={<CustomersPage />} />
              <Route path="/customers/:id" element={<CustomerPage />} />
              <Route path="/segments" element={<SegmentsPage />} />
              <Route path="/leads" element={<LeadsPage />} />
              <Route path="/leads/:id" element={<LeadPage />} />
              <Route path="/follow-ups" element={<FollowUpsPage />} />
              <Route
                path="/campaigns"
                element={
                  staff?.role === "admin" ? <CampaignsPage /> : <Forbidden />
                }
              />
              <Route
                path="/campaigns/new"
                element={
                  staff?.role === "admin" ? (
                    <CampaignCreatePage />
                  ) : (
                    <Forbidden />
                  )
                }
              />
              <Route
                path="/campaigns/:id"
                element={
                  staff?.role === "admin" ? <CampaignPage /> : <Forbidden />
                }
              />
              <Route
                path="/recurring-campaigns"
                element={
                  staff?.role === "admin" ? <RecurringPage /> : <Forbidden />
                }
              />
              <Route
                path="/recurring-campaigns/new"
                element={
                  staff?.role === "admin" ? (
                    <RecurringCreatePage />
                  ) : (
                    <Forbidden />
                  )
                }
              />
              <Route
                path="/recurring-campaigns/:id"
                element={
                  staff?.role === "admin" ? (
                    <RecurringDetailPage />
                  ) : (
                    <Forbidden />
                  )
                }
              />
              <Route
                path="/analytics"
                element={
                  staff?.role === "admin" ? <AnalyticsPage /> : <Forbidden />
                }
              />
              <Route
                path="/knowledge"
                element={
                  staff?.role === "admin" ? <KnowledgePage /> : <Forbidden />
                }
              />
              <Route
                path="/knowledge/new"
                element={
                  staff?.role === "admin" ? <KnowledgeEditor /> : <Forbidden />
                }
              />
              <Route
                path="/knowledge/:id"
                element={
                  staff?.role === "admin" ? <KnowledgeEditor /> : <Forbidden />
                }
              />
              <Route
                path="/operations"
                element={
                  staff?.role === "admin" ? <OperationsPage /> : <Forbidden />
                }
              />
              <Route
                path="/settings"
                element={
                  staff?.role === "admin" ? <SettingsPage /> : <Forbidden />
                }
              />
              <Route
                path="*"
                element={<Placeholder title="Page not found" />}
              />
            </Routes>
          </Suspense>
        </FeatureBoundary>
      </main>
    </div>
  );
}
function Placeholder({ title }: { title: string }) {
  return (
    <>
      <h1>{title}</h1>
      <div className="panel placeholder">
        <p>This page is unavailable.</p>
        <Link to="/">Return to overview</Link>
      </div>
    </>
  );
}
function Forbidden() {
  return (
    <div className="panel placeholder">
      <h1>Access denied</h1>
      <p>Your staff role cannot access this page.</p>
    </div>
  );
}
function AgentHome() {
  return (
    <>
      <h1>Workspace</h1>
      <p>Use the navigation to open your worklists.</p>
      <div className="panel placeholder">
        <Link to="/inbox">Open inbox</Link>
      </div>
    </>
  );
}
function Metric({
  label,
  value,
  note,
  Icon,
}: {
  label: string;
  value: number | string | null | undefined;
  note?: string;
  Icon: typeof Users;
}) {
  return (
    <div className="panel metric">
      <div className="metric-head">
        <span>{label}</span>
        <Icon size={18} aria-hidden="true" />
      </div>
      <strong>{typeof value === "string" ? value : format(value)}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}
const shortDate = (value: string) =>
  new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const statusLabel = (value: string) => value.replaceAll("_", " ");
const barWidth = (value: number, max: number) =>
  `${Math.max(value > 0 ? 3 : 0, max > 0 ? (value / max) * 100 : 0)}%`;
function VisualRow({
  label,
  value,
  max,
  tone = "teal",
}: {
  label: string;
  value: number;
  max: number;
  tone?: "teal" | "clay" | "gold";
}) {
  return (
    <div className="visual-row">
      <div className="visual-row-label">
        <span>{label}</span>
        <strong>{format(value)}</strong>
      </div>
      <div className="bar-track" aria-hidden="true">
        <span
          className={`bar-fill ${tone}`}
          style={{ width: barWidth(value, max) }}
        />
      </div>
    </div>
  );
}
function Dashboard() {
  const { session } = useAuth();
  const [days, setDays] = useState(7);
  const { scope, setScope, ready: scopeReady } = useEvidenceScope();
  const token = session!.access_token;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const startDate = new Date(today + "T00:00:00Z");
  startDate.setUTCDate(startDate.getUTCDate() - days + 1);
  const params = {
    start: startDate.toISOString().slice(0, 10),
    end: new Date(new Date(today + "T00:00:00Z").getTime() + 86400000)
      .toISOString()
      .slice(0, 10),
    timezone: "Asia/Kolkata",
    scope,
  };
  const overview = useQuery({
    queryKey: ["overview", days, scope],
    enabled: scopeReady,
    queryFn: ({ signal }) =>
      apiGet<Overview>("/analytics/overview", token, params, signal),
  });
  const trends = useQuery({
    queryKey: ["trends", days, scope],
    enabled: scopeReady,
    queryFn: ({ signal }) =>
      apiGet<Trends>("/analytics/trends", token, params, signal),
  });
  const campaigns = useQuery({
    queryKey: ["campaigns", days, scope],
    enabled: scopeReady,
    queryFn: ({ signal }) =>
      apiGet<Campaigns>(
        "/analytics/campaigns",
        token,
        { ...params, page: 1, pageSize: 5 },
        signal,
      ),
  });
  const review = useQuery({
    queryKey: ["human-review"],
    queryFn: ({ signal }) =>
      apiGet<{ total: number }>(
        "/conversations",
        token,
        {
          page: 1,
          pageSize: 1,
          status: "open",
          automationMode: "human",
          unreadOnly: "true",
        },
        signal,
      ),
  });
  const operations = useQuery({
    queryKey: ["dashboard-operations"],
    queryFn: ({ signal }) =>
      apiGet<{ counts: Array<{ status: string; count: number }> }>(
        "/admin/operations",
        token,
        { limit: 25 },
        signal,
      ),
  });
  const data = overview.data!;
  if (overview.isPending)
    return (
      <>
        <h1>Overview</h1>
        <div className="dashboard-grid">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="panel skeleton" />
          ))}
        </div>
      </>
    );
  if (overview.isError)
    return (
      <div className="panel placeholder" role="alert">
        <h1>Overview unavailable</h1>
        <p>{overview.error.message}</p>
        <button className="button" onClick={() => overview.refetch()}>
          Try again
        </button>
      </div>
    );
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p>
            Monitor your outreach, customer engagement and business performance.
          </p>
        </div>
        <div className="head-actions">
          <label className="field">
            Evidence scope
            <select
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as "mock" | "live")
              }
            >
              <option value="mock">Simulated mock</option>
              <option value="live">Live evidence</option>
            </select>
          </label>
          <div className="period" role="group" aria-label="Reporting period">
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                aria-pressed={days === n}
                onClick={() => setDays(n)}
              >
                {n} days
              </button>
            ))}
          </div>
          <Link className="button" to="/inbox">
            View inbox
          </Link>
          <Link className="button primary" to="/campaigns/new">
            Create campaign
          </Link>
        </div>
      </div>
      <p className="report-note">
        <span className="report-dot" />{" "}
        {data.filters.scope === "live"
          ? "Live evidence"
          : "Simulated mock data"}{" "}
        · {data.filters.timezone} · {shortDate(data.filters.start)} to{" "}
        {shortDate(data.filters.end)} (end exclusive) · {days} day reporting
        period
      </p>
      <section
        className="dashboard-grid"
        aria-label="Outreach and executive KPIs"
      >
        <div className="panel outreach">
          <div className="card-heading">
            <h2>Outreach in period</h2>
            <Send size={18} aria-hidden="true" />
          </div>
          <strong className="hero-number">
            {format(data.outreach.uniqueTargetedCustomers)}
          </strong>
          <span>targeted customers</span>
          <p>Distinct campaign recipients created in this reporting period.</p>
          <div className="mini-grid">
            {[
              ["Reserved", data.outreach.reservedMessages],
              ["Accepted", data.outreach.acceptedMessages],
              ["Delivered", data.outreach.deliveredMessages],
              ["Inbound responders", data.engagement.uniqueRespondingCustomers],
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{format(value as number)}</strong>
              </div>
            ))}
          </div>
        </div>
        <div className="kpis">
          <Metric
            label="Response rate"
            value={rate(data.engagement.campaignResponseRate)}
            note="Targeted recipient cohort"
            Icon={TrendingUp}
          />
          <Metric
            label="New leads"
            value={data.crm.newLeads}
            Icon={UserRoundPlus}
          />
          <Metric
            label="Autonomous replies"
            value={data.automation.acceptedAutonomousReplies}
            Icon={Sparkles}
          />
          <Metric
            label="Conversions"
            value={data.crm.convertedTransitions}
            Icon={CheckCheck}
          />
        </div>
        <div className="panel chart-card">
          <h2>Engagement over time</h2>
          <p>
            Independent daily accepted campaign sends and responding customers
          </p>
          {trends.isPending ? (
            <div className="skeleton chart-skeleton" />
          ) : trends.isError ? (
            <p role="alert">
              Trends unavailable.{" "}
              <button onClick={() => trends.refetch()}>Retry</button>
            </p>
          ) : trends.data.buckets.length === 0 ? (
            <p>No engagement data in this period.</p>
          ) : (
            <Suspense fallback={<div className="skeleton chart-skeleton" />}>
              <DashboardChart buckets={trends.data.buckets} />
            </Suspense>
          )}
        </div>
      </section>
      <section className="lower-grid">
        <div className="panel">
          <div className="card-heading">
            <h2>Message performance</h2>
            <ChartNoAxesCombined size={18} aria-hidden="true" />
          </div>
          <p className="card-subtitle">
            Campaign targets and all outbound message events in period
          </p>
          <div className="visual-list">
            <VisualRow
              label="Targeted customers"
              value={data.outreach.uniqueTargetedCustomers}
              max={Math.max(
                data.outreach.uniqueTargetedCustomers,
                data.outreach.reservedMessages,
                data.outreach.acceptedMessages,
                data.outreach.deliveredMessages,
                1,
              )}
            />
            <VisualRow
              label="Reserved messages"
              value={data.outreach.reservedMessages}
              max={Math.max(
                data.outreach.uniqueTargetedCustomers,
                data.outreach.reservedMessages,
                data.outreach.acceptedMessages,
                data.outreach.deliveredMessages,
                1,
              )}
              tone="clay"
            />
            <VisualRow
              label="Accepted messages"
              value={data.outreach.acceptedMessages}
              max={Math.max(
                data.outreach.uniqueTargetedCustomers,
                data.outreach.reservedMessages,
                data.outreach.acceptedMessages,
                data.outreach.deliveredMessages,
                1,
              )}
            />
            <VisualRow
              label="Delivered messages"
              value={data.outreach.deliveredMessages}
              max={Math.max(
                data.outreach.uniqueTargetedCustomers,
                data.outreach.reservedMessages,
                data.outreach.acceptedMessages,
                data.outreach.deliveredMessages,
                1,
              )}
              tone="gold"
            />
          </div>
          <small className="card-footnote">
            Different event times and populations; bar lengths compare counts
            only.
          </small>
        </div>
        <div className="panel">
          <div className="card-heading">
            <h2>AI automation</h2>
            <Bot size={18} aria-hidden="true" />
          </div>
          <p className="card-subtitle">
            Independent response and handoff events
          </p>
          <div className="visual-list">
            <VisualRow
              label="Autonomous accepted"
              value={data.automation.acceptedAutonomousReplies}
              max={Math.max(
                data.automation.acceptedAutonomousReplies,
                data.automation.humanReplies,
                data.automation.handoffs,
                1,
              )}
            />
            <VisualRow
              label="Human replies"
              value={data.automation.humanReplies}
              max={Math.max(
                data.automation.acceptedAutonomousReplies,
                data.automation.humanReplies,
                data.automation.handoffs,
                1,
              )}
              tone="clay"
            />
            <VisualRow
              label="Handoffs"
              value={data.automation.handoffs}
              max={Math.max(
                data.automation.acceptedAutonomousReplies,
                data.automation.humanReplies,
                data.automation.handoffs,
                1,
              )}
              tone="gold"
            />
          </div>
          <div className="card-summary">
            <span>Inbound decision coverage</span>
            <strong>{rate(data.automation.handlingRate)}</strong>
          </div>
          <small className="card-footnote">
            Coverage measures decisions, not successful replies.
          </small>
        </div>
        <div className="panel">
          <div className="card-heading">
            <h2>Lead pipeline</h2>
            <Layers3 size={18} aria-hidden="true" />
          </div>
          <div className="card-summary pipeline-summary">
            <span>Active leads now</span>
            <strong>{format(data.crm.currentActiveLeads)}</strong>
          </div>
          <div className="visual-list">
            {Object.entries(data.crm.currentStatusDistribution).length === 0 ? (
              <p>No lead statuses available.</p>
            ) : (
              Object.entries(data.crm.currentStatusDistribution).map(
                ([label, value]) => (
                  <VisualRow
                    key={label}
                    label={statusLabel(label)}
                    value={value}
                    max={Math.max(
                      ...Object.values(data.crm.currentStatusDistribution),
                      1,
                    )}
                    tone={
                      label === "lost"
                        ? "gold"
                        : label === "converted"
                          ? "clay"
                          : "teal"
                    }
                  />
                ),
              )
            )}
          </div>
          <small className="card-footnote">
            Current status snapshot includes converted and lost outcomes.
          </small>
          <div className="card-summary">
            <span>Created cohort conversion</span>
            <strong>{rate(data.crm.cohortConversionRate)}</strong>
          </div>
        </div>
      </section>
      <section className="panel table-panel">
        <div className="section-heading">
          <div>
            <h2>Recent campaigns</h2>
            <p>Campaigns created in the selected period · lifetime outcomes</p>
          </div>
          <Link to="/campaigns">
            View campaigns <ArrowUpRight size={14} aria-hidden="true" />
          </Link>
        </div>
        {campaigns.isPending ? (
          <div className="skeleton" />
        ) : campaigns.isError ? (
          <p role="alert">
            Campaigns unavailable.{" "}
            <button onClick={() => campaigns.refetch()}>Retry</button>
          </p>
        ) : campaigns.data.items.length === 0 ? (
          <p>No campaigns in this period.</p>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Campaign</th>
                  <th>Status</th>
                  <th>Accepted</th>
                  <th>Response rate</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.data.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link to={`/campaigns/${c.id}`}>{c.name}</Link>
                    </td>
                    <td>
                      <span className={`status-pill ${c.status.toLowerCase()}`}>
                        {statusLabel(c.status)}
                      </span>
                    </td>
                    <td>{format(c.accepted)}</td>
                    <td>{rate(c.response_rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel attention">
        <div className="card-heading">
          <h2>Attention required</h2>
          <TriangleAlert size={18} aria-hidden="true" />
        </div>
        <div className="attention-grid">
          <div>
            <h3>
              <UserCircle2 size={17} aria-hidden="true" /> Human review
            </h3>
            <p>
              {review?.isPending
                ? "Loading review queue…"
                : review?.isError
                  ? "Review queue unavailable."
                  : `${format(review?.data?.total)} open human conversations with unread messages.`}
            </p>
            <Link to="/inbox?status=open&automationMode=human&unreadOnly=true">
              Open review queue
            </Link>
          </div>
          <div>
            <h3>
              <CalendarClock size={17} aria-hidden="true" /> Upcoming follow-ups
            </h3>
            <p>
              <strong>{format(data.followUps.overdueCurrent)}</strong> overdue ·{" "}
              {format(data.followUps.scheduledCurrent)} scheduled
            </p>
            <Link to="/follow-ups">Open follow-ups</Link>
          </div>
          <div>
            <h3>
              <CircleHelp size={17} aria-hidden="true" /> Uncertain outcomes
            </h3>
            <p>
              <strong>{format(data.outreach.uncertainMessages)}</strong> in
              period
            </p>
          </div>
          <div>
            <h3>
              <ShieldAlert size={17} aria-hidden="true" /> Failed background
              jobs
            </h3>
            <p>
              {operations.isPending
                ? "Loading failed jobs…"
                : operations.isError
                  ? "Failed job count unavailable."
                  : `${format(operations.data.counts.filter((item) => item.status === "failed").reduce((total, item) => total + item.count, 0))} failed jobs now.`}
            </p>
            <Link to="/operations">Open operations</Link>
          </div>
        </div>
      </section>
    </>
  );
}
class FeatureBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="panel" role="alert">
          <h2>This page could not be displayed</h2>
          <p>Try loading the page again.</p>
          <button
            className="button"
            onClick={() => this.setState({ failed: false })}
          >
            Retry
          </button>
        </div>
      );
    return this.props.children;
  }
}
const InboxBoundary = FeatureBoundary;

export function App() {
  const { session, staff, loading, error, signOut } = useAuth();
  if (loading) return <div className="center-state">Loading workspace…</div>;
  if (!session)
    return (
      <Routes>
        <Route path="*" element={<Login />} />
      </Routes>
    );
  if (error || !staff)
    return (
      <div className="center-state panel" role="alert">
        <h1>Workspace access unavailable</h1>
        <p>{error || "No active staff profile was found."}</p>
        <button className="button" onClick={signOut}>
          Sign out
        </button>
      </div>
    );
  return <Shell />;
}
