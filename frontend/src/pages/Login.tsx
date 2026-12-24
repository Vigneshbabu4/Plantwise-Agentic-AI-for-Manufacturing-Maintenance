import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  ArrowLeft,
  Factory,
  ShieldCheck,
  UserRound,
  LogOut,
} from "lucide-react";
import { api, Row, useData, Table, Panel, Loading } from "../services/common";
import { FactoryView, usePublicTheme } from "./Landing";
import "./login.css";

const responsibility: Record<string, string> = {
  Administrator: "Publish the 14 monthly datasets and manage access.",
  "Plant Manager":
    "Review plant performance, investigate issues and approve work.",
  "Maintenance Engineer": "Plan maintenance, review costs and manage budgets.",
  Technician: "View your assigned jobs, priorities and schedule.",
  "Production Manager": "Manage production, downtime, stock and purchases.",
};
function clearSession() {
  sessionStorage.removeItem("access");
  sessionStorage.removeItem("pwThread");
  window.speechSynthesis?.cancel();
}
export async function logout() {
  await api("auth/logout", {});
  clearSession();
  location.replace("/login");
}
export function SignOut() {
  return (
    <button onClick={logout}>
      <LogOut />
      Sign out
    </button>
  );
}
export function Tasks() {
  const rows = useData("auth/tasks");
  if (!rows) return <Loading />;
  const open = rows.filter(
    (r: Row) => !["Completed", "Cancelled"].includes(r.status),
  );
  return (
    <>
      <Panel title="Assigned work">
        {open.length ? (
          <Table rows={open} />
        ) : (
          <p>No open assignments in this snapshot.</p>
        )}
      </Panel>
      <Panel title="Previous assignments">
        <Table rows={rows.filter((r: Row) => !open.includes(r))} />
      </Panel>
    </>
  );
}
export function Login({ session }: { session: Row }) {
  const [role, choose] = useState(""),
    [busy, wait] = useState(false),
    [error, setError] = useState("");
  const path = useLocation().pathname;
  const { dark, themeButton } = usePublicTheme();
  return (
    <div
      className={dark ? "pw-home login-home pw-night" : "pw-home login-home"}
    >
      <div className="pw-bar">
        <div className="pw-wrap">
          <Link className="pw-logo" to="/">
            <Factory />
            Plantwise
          </Link>
          <div className="pw-access">
            {themeButton}
            <Link to="/" className="login-back" aria-label="Back to home">
              <ArrowLeft />
              <span>Back to home</span>
            </Link>
          </div>
        </div>
      </div>
      <div className="pw-wrap login-grid">
        <div className="login-art">
          <div className="pw-eyebrow">
            <span />
            Manufacturing intelligence
          </div>
          <h1>
            Welcome to{" "}
            <em>
              Plantwise<span>.</span>
            </em>
          </h1>
          <FactoryView />
        </div>
        <form
          className="login-card"
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            setError("");
            const form = new FormData(e.currentTarget);
            try {
              const user = await api("auth/login", {
                role,
                employee: form.get("employee") || "",
                technician: form.get("technician") || "",
                key: form.get("key") || "",
              });
              clearSession();
              const feature = path.split("/")[1];
              location.replace(
                !["/login", "/dashboard"].includes(path) &&
                  user.pages.includes(feature)
                  ? path
                  : "/" + user.home,
              );
            } catch (e: any) {
              setError(e.message);
              wait(false);
            }
          }}
        >
          <div className="login-badge">
            <UserRound />
          </div>
          <h2>Sign in</h2>
          <p>Choose your role to open your workspace.</p>
          <label>
            Role
            <select
              aria-label="Role"
              required
              value={role}
              onChange={(e) => {
                choose(e.target.value);
                setError("");
              }}
            >
              <option value="" disabled>
                Select your role
              </option>
              {session.roles.map((r: string) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {role && (
            <div className="role-note" aria-live="polite">
              {responsibility[role]}
            </div>
          )}
          {session.employees && (
            <label>
              Employee ID
              <input required name="employee" autoComplete="username" />
            </label>
          )}
          {!session.employees && role === "Technician" && (
            <label>
              Technician ID
              <select
                aria-label="Technician ID"
                name="technician"
                required
                defaultValue=""
              >
                <option value="">Choose your ID</option>
                {session.technicians.map((id: string) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
          )}
          {(session.employees || session.locked) && (
            <label>
              {session.employees ? "Password" : "Access key"}
              <input
                required
                type="password"
                name="key"
                autoComplete="current-password"
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="pw-primary" disabled={busy || !role}>
            {busy ? "Opening…" : "Sign in"}
            <ArrowRight />
          </button>
          <small>
            <ShieldCheck />
            {session.employees
              ? "Employee sign-in · Assigned roles only"
              : session.locked
                ? "Role key required · Historical simulation"
                : "Local simulation · Anyone can select any role, including Administrator."}
          </small>
        </form>
      </div>
    </div>
  );
}
