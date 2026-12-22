import { useEffect, useState, Component, ReactNode } from "react";
import {
  Routes,
  Route,
  Navigate,
  NavLink,
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  MessageCircle,
  Factory,
  LayoutDashboard,
  Building2,
  ScanSearch,
  ShieldCheck,
  ChartSpline,
  ChartNoAxesCombined,
  CalendarDays,
  Users,
  Package,
  CalendarRange,
  Wallet,
  Library,
  History,
  Files,
  ClipboardCheck,
  Database,
  Settings,
  PanelLeft,
  Search,
  Bell,
  Clock3,
  ChevronDown,
  Menu,
  X,
} from "lucide-react";
import { Context, useData, Loading, Row, Facts, api } from "./services/common";
import { ManagerChat } from "./pages/Manager";
import Landing from "./pages/Landing";
import { Overview, Profile } from "./pages/Overview";
import { Operations } from "./pages/Operations";
import { Workflow } from "./pages/Workflow";
import { Button } from "./components/ui/button";
const groups = [
  "Overview",
  "Intelligence",
  "Operations",
  "Knowledge",
  "Administration",
];
const items: [string, string, typeof LayoutDashboard, number][] = [
  ["dashboard", "Dashboard", LayoutDashboard, 0],
  ["plants", "Plant Overview", Building2, 0],
  ["chat", "Manager Chat", MessageCircle, 1],
  ["investigate", "AI Investigation", ScanSearch, 1],
  ["risk", "Risk Assessment", ShieldCheck, 1],
  ["predictive", "Predictive Maintenance", ChartSpline, 1],
  ["failures", "Failure Analysis", ChartNoAxesCombined, 1],
  ["planning", "Maintenance Planning", CalendarDays, 2],
  ["technicians", "Technician Management", Users, 2],
  ["inventory", "Inventory and Spare Parts", Package, 2],
  ["production", "Production Schedule", CalendarRange, 2],
  ["budget", "Budget Management", Wallet, 2],
  ["knowledge", "Knowledge Base", Library, 3],
  ["history", "Investigation History", History, 3],
  ["reports", "Reports", Files, 3],
  ["approvals", "Approval Centre", ClipboardCheck, 4],
  ["quality", "Data Quality", Database, 4],
  ["settings", "Settings", Settings, 4],
];
class Boundary extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: "" };
  static getDerivedStateFromError(e: Error) {
    return { error: e.message };
  }
  render() {
    return this.state.error ? (
      <section role="alert">
        <h2>Unable to load data</h2>
        <p>{this.state.error}</p>
        <Button onClick={() => location.reload()}>Retry</Button>{" "}
        <button
          onClick={() => {
            sessionStorage.removeItem("access");
            location.assign("/");
          }}
        >
          Reset session
        </button>
      </section>
    ) : (
      this.props.children
    );
  }
}
function Content() {
  const loc = useLocation(),
    nav = useNavigate(),
    page = loc.pathname.split("/")[1];
  const [small, collapse] = useState(false),
    [open, toggle] = useState(false),
    [plant, select] = useState(""),
    [period, setPeriod] = useState("0"),
    [from, start] = useState(""),
    [to, end] = useState(""),
    [q, set] = useState(""),
    [pop, show] = useState(""),
    [toast, msg] = useState("");
  const meta = useData("plants"),
    user = useData("profile"),
    results = useData(q ? "machines?size=6&q=" + encodeURIComponent(q) : ""),
    alerts = useData(
      pop === "alerts" ? "dashboard/summary?plant=" + plant : "",
    );
  if (!meta || !user) return <Loading />;
  const notify = (x: string) => {
    msg(x);
    setTimeout(() => msg(""), 4000);
  };
  const a =
    period === "custom"
      ? from || meta.first
      : period === "0"
        ? meta.first
        : new Date(Date.parse(meta.last) - (+period - 1) * 86400000)
            .toISOString()
            .slice(0, 10);
  const b = period === "custom" ? to || meta.last : meta.last;
  const span = "start=" + a + "&end=" + b,
    params = "plant=" + plant + "&" + span;
  const name =
    page === "machines"
      ? "Machine profile"
      : items.find((x) => x[0] === page)?.[1] || "About Plantwise";
  const timed = [
    "dashboard",
    "machines",
    "plants",
    "production",
    "failures",
  ].includes(page);
  const scoped = [
    "dashboard",
    "plants",
    "risk",
    "technicians",
    "planning",
    "production",
    "inventory",
    "budget",
    "failures",
    "reports",
  ].includes(page);
  const about = <PanelAbout team={user.team} />;
  return (
    <Context.Provider
      value={{ plant, span, params, notify, gemini: user.gemini }}
    >
      <div
        className={"shell " + (small ? "compact " : "") + (open ? "open" : "")}
      >
        {open && (
          <button
            aria-label="Close menu"
            className="shade"
            onClick={() => toggle(false)}
          />
        )}
        <nav>
          <Link className="brand" to="/">
            <Factory />
            <span>Plantwise</span>
          </Link>
          {groups.map((g, i) => (
            <div key={g}>
              <h4>{g}</h4>
              {items
                .filter((x) => x[3] === i)
                .map(([url, title, Icon]) => (
                  <NavLink
                    title={title}
                    key={url}
                    to={"/" + url}
                    end={!url}
                    onClick={() => toggle(false)}
                  >
                    <Icon />
                    <span>{title}</span>
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
        <div className="workspace">
          <header>
            <button
              className="desktop"
              aria-label="Collapse sidebar"
              onClick={() => collapse(!small)}
            >
              <PanelLeft />
            </button>
            <button
              className="mobile"
              aria-label="Menu"
              onClick={() => toggle(true)}
            >
              <Menu />
            </button>
            <div className="global">
              <label className="search">
                <Search />
                <input
                  value={q}
                  placeholder="Search machines…"
                  onChange={(e) => set(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") set("");
                    if (e.key === "Enter" && results?.items.length) {
                      nav("/machines/" + results.items[0].equipment_id);
                      set("");
                    }
                  }}
                />
              </label>
              {q && (
                <div className="popup">
                  {results?.items.map((x: Row) => (
                    <Link
                      key={x.equipment_id}
                      onClick={() => set("")}
                      to={"/machines/" + x.equipment_id}
                    >
                      {x.equipment_id} · {x.equipment_type} · {x.model}
                    </Link>
                  ))}
                  {results?.total === 0 && "No machines found"}
                </div>
              )}
            </div>
            <div className="snapshot">
              <Clock3 />
              Historical simulation
            </div>
            <button
              aria-label="Notifications"
              onClick={() => show(pop === "alerts" ? "" : "alerts")}
            >
              <Bell />
            </button>
            <button
              className="avatar"
              aria-label="Profile"
              onClick={() => show(pop === "user" ? "" : "user")}
            >
              {user.role
                .split(" ")
                .map((x: string) => x[0])
                .join("")}
            </button>
            {pop && (
              <div className="popup right" onClick={() => show("")}>
                {pop === "user" ? (
                  <>
                    <b>{user.name}</b>
                    {user.role}
                    <Link to="/settings">Settings</Link>
                    <Link to="/about">About Plantwise</Link>
                  </>
                ) : (
                  alerts && (
                    <>
                      <b>Snapshot alerts</b>
                      <Link to="/planning">
                        {alerts.metrics[3]} overdue maintenance
                      </Link>
                      <Link to="/risk">
                        {alerts.metrics[2]} high-risk machines
                      </Link>
                      <Link to="/inventory">
                        {alerts.metrics[7]} reorder alerts
                      </Link>
                    </>
                  )
                )}
              </div>
            )}
          </header>
          <main>
            <div className="heading">
              <div>
                <h1>{name}</h1>
                <p>
                  Historical simulation ·{" "}
                  {new Date(meta.last).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })}{" "}
                  · IST
                </p>
              </div>
              <div className="filters">
                {scoped && (
                  <label>
                    <Building2 />
                    <select
                      aria-label="Plant"
                      value={plant}
                      onChange={(e) => select(e.target.value)}
                    >
                      <option value="">All plants</option>
                      {meta.plants.map((x: string) => (
                        <option key={x} value={x}>
                          Plant {x[1]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {timed && (
                  <label>
                    <CalendarDays />
                    <select
                      aria-label="Date range"
                      value={period}
                      onChange={(e) => setPeriod(e.target.value)}
                    >
                      <option value="0">All recorded dates</option>
                      <option value="1">Last 24 hours</option>
                      {[7, 30, 90].map((n) => (
                        <option key={n} value={n}>
                          Last {n} days
                        </option>
                      ))}
                      <option value="custom">Custom range</option>
                    </select>
                  </label>
                )}
              </div>
            </div>
            {timed && period === "custom" && (
              <div className="filters">
                <input
                  aria-label="From"
                  type="date"
                  min={meta.first}
                  max={b}
                  value={a}
                  onChange={(e) => start(e.target.value)}
                />
                <input
                  aria-label="Until"
                  type="date"
                  min={a}
                  max={meta.last}
                  value={b}
                  onChange={(e) => end(e.target.value)}
                />
              </div>
            )}
            {timed && period !== "0" && (
              <small>
                Range applies to trends, downtime, spend and historical logs.
                Condition and resource counts reflect the final snapshot.
              </small>
            )}
            <Boundary
              key={
                loc.pathname +
                (loc.pathname.startsWith("/machines/") ? "" : params)
              }
            >
              <Routes>
                <Route path="/chat" element={<ManagerChat />} />
                <Route
                  path="/updates"
                  element={<Navigate replace to="/dashboard" />}
                />
                <Route path="/dashboard" element={<Overview />} />
                <Route
                  path="/machines"
                  element={<Navigate replace to="/plants" />}
                />
                <Route path="/machines/:mid" element={<Profile />} />
                <Route
                  path="/investigate/:mid"
                  element={<Workflow key={loc.pathname} page="investigate" />}
                />
                <Route
                  path="/history/:id"
                  element={<Workflow key={loc.pathname} page="history" />}
                />
                {items
                  .slice(1)
                  .filter((x) => !["settings", "chat"].includes(x[0]))
                  .map(([k]) => (
                    <Route
                      key={k}
                      path={"/" + k}
                      element={
                        [
                          "knowledge",
                          "history",
                          "approvals",
                          "investigate",
                          "reports",
                        ].includes(k) ? (
                          <Workflow key={k} page={k} />
                        ) : (
                          <Operations key={k} page={k} />
                        )
                      }
                    />
                  ))}
                <Route
                  path="/settings"
                  element={
                    <>
                      <section>
                        <h2>Session settings</h2>
                        <Facts
                          row={{
                            role: user.role,
                            timezone: "Asia/Kolkata",
                            currency: "INR",
                            observation: meta.observed,
                          }}
                        />
                        <form
                          className="ask"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const old = sessionStorage.access || "";
                            sessionStorage.access = new FormData(
                              e.currentTarget,
                            ).get("token");
                            try {
                              await api("profile");
                              location.reload();
                            } catch {
                              sessionStorage.access = old;
                              notify("Invalid role key");
                            }
                          }}
                        >
                          <input
                            name="token"
                            type="password"
                            placeholder="Role key · blank for default"
                          />
                          <Button>Change session</Button>
                        </form>
                      </section>
                      {about}
                    </>
                  }
                />
                <Route path="/about" element={about} />
              </Routes>
            </Boundary>
          </main>
        </div>
        {toast && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
function PanelAbout({ team }: { team: string }) {
  return (
    <section>
      <h2>About Plantwise</h2>
      <p>
        Maintenance intelligence and operational risk assessment. Historical
        simulation only.
      </p>
      <strong>{team}</strong>
    </section>
  );
}
export default function App() {
  const path = useLocation().pathname;
  useEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [path]);
  return <Boundary>{path === "/" ? <Landing /> : <Content />}</Boundary>;
}
