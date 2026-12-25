import { Equipment, MachineView, PartView } from "../components/Equipment";
import { ProductionSummary } from "./Fleet";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  Cpu,
  TriangleAlert,
  ShieldAlert,
  CalendarClock,
  Timer,
  IndianRupee,
  Users,
  PackageOpen,
  ArrowUpRight,
} from "lucide-react";
import {
  Panel,
  Table,
  Facts,
  Row,
  useScope,
  useData,
  Loading,
  money,
  Value,
} from "../services/common";
import { Plot } from "../components/charts/Plot";
const metrics = [
  "Total machines",
  "Needs attention",
  "High risk",
  "Overdue maintenance",
  "Downtime",
  "Maintenance spend",
  "Available technicians",
  "Reorder alerts",
];
const icons = [
  Cpu,
  TriangleAlert,
  ShieldAlert,
  CalendarClock,
  Timer,
  IndianRupee,
  Users,
  PackageOpen,
];
const paths = [
  "plants",
  "risk",
  "risk",
  "planning",
  "failures",
  "budget",
  "technicians",
  "inventory",
];
export const columns =
  "equipment_id,equipment_type,facility_id,risk,health,factors,next_service";
export function Overview() {
  const { params, allowed } = useScope(),
    d = useData("dashboard/summary?" + params);
  const [field, set] = useState("Temperature (degC)");
  const cases = useData("reports");
  if (!d) return <Loading />;
  return (
    <>
      <ProductionSummary />
      <div className="cards">
        {metrics.map((x, i) => {
          const Icon = icons[i];
          return (
            <Link key={x} to={"/" + (allowed(paths[i]) ? paths[i] : "reports")}>
              <span className={"tile t" + i}>
                <Icon />
              </span>
              <div>
                <small>{x}</small>
                <b>
                  {i === 5
                    ? money(d.metrics[i])
                    : d.metrics[i] + (i === 4 ? " h" : "")}
                </b>
              </div>
            </Link>
          );
        })}
      </div>
      <Equipment key={params} />
      <div className="split">
        <Panel
          title="Sensor trends"
          action={
            <select
              aria-label="Sensor"
              value={field}
              onChange={(e) => set(e.target.value)}
            >
              <option value="Temperature (degC)">Temperature (°C)</option>
              <option>Vibration (mm/s)</option>
            </select>
          }
        >
          <Plot rows={d.trend} field={field} />
        </Panel>
        <Panel title="Machine health">
          <Plot rows={d.health} ring />
        </Panel>
      </div>
      <Panel
        title="Priority inspection queue"
        action={
          <Link to="/risk">
            View risk assessment <ArrowUpRight />
          </Link>
        }
      >
        <Table rows={d.queue} cols={columns} limit={5} />
      </Panel>
      <div className="pair">
        {[
          ["downtime", "Plant downtime", "Hours"],
          ["spending", "Monthly expenditure", "INR"],
          ["failures", "Failure frequency"],
          ["backlog", "Open maintenance"],
          ["risk", "Risk distribution"],
        ].map(([k, title, u]) => (
          <Panel key={k} title={title}>
            <Plot rows={d[k]} unit={u} ring={k === "risk"} />
          </Panel>
        ))}
        <Panel title="Critical observations">
          <Table rows={d.critical} cols="equipment_id,factors" limit={4} />
        </Panel>
      </div>
      <Panel title="Recent maintenance">
        <Table
          rows={d.recent}
          cols="equipment_id,start_time,maintenance_type,reported_fault,action_taken,cost_inr"
        />
      </Panel>
      <Panel title="Upcoming maintenance">
        <Table
          rows={d.upcoming}
          cols="equipment_id,scheduled_start,maintenance_type,priority,duration_hours,estimated_cost_inr"
        />
      </Panel>
      {cases?.length > 0 && (
        <Panel title="Latest investigations">
          {cases.slice(0, 4).map((r: Row) => (
            <Link key={r.id} to={"/history/" + r.id}>
              {r.machine} · {r.question} — {r.summary}
            </Link>
          ))}
        </Panel>
      )}
    </>
  );
}
export function Profile() {
  const { mid } = useParams(),
    { span } = useScope(),
    [tabs, changeTab] = useSearchParams(),
    tab = Number(tabs.get("tab") || 0),
    set = (i: number) => changeTab({ tab: String(i) });
  const path = "machines/" + mid,
    r = useData(path),
    s = useData(path + "/sensors?" + span);
  if (!r || !s) return <Loading />;
  return (
    <>
      <h2>
        {mid} · {r.equipment_type} · {r.model} <Value v={r.risk} k="risk" />
      </h2>
      <div className="tabs">
        {[
          "Overview",
          "Sensor Analytics",
          "Maintenance History",
          "Breakdown History",
          "AI Investigation",
          "Risk Factors",
          "Spare Parts",
          "Recommendations",
        ].map((x, i) =>
          i === 4 ? (
            <Link key={x} to={"/investigate/" + mid}>
              {x}
            </Link>
          ) : (
            <button
              className={tab === i ? "active" : ""}
              key={x}
              onClick={() => set(i)}
            >
              {x}
            </button>
          ),
        )}
      </div>
      {tab === 0 && <MachineView r={r} />}
      {tab === 6 && <PartView model={r.model} />}
      {tab === 0 && (
        <Panel title="Recorded condition">
          <Facts row={r} />
        </Panel>
      )}
      {tab === 1 && (
        <>
          {Object.keys(s[0] || {})
            .filter((k) => k.includes("("))
            .map((k) => (
              <Panel key={k} title={k}>
                <Plot rows={s} field={k} />
              </Panel>
            ))}
          <Panel title="Valid means & flagged samples">
            <Table key={span} rows={s} />
          </Panel>
        </>
      )}
      {[2, 3, 6].includes(tab) && (
        <section key={tab + span}>
          <Table
            path={
              tab === 6
                ? "inventory?qmodel=" + r.model
                : path + (tab === 2 ? "/maintenance?" : "/breakdowns?") + span
            }
          />
          {tab === 2 && (
            <>
              <h2>Inspections</h2>
              <Table path={path + "/inspections?" + span} />
            </>
          )}
        </section>
      )}
      {tab === 5 && (
        <section>
          <Facts
            row={{
              risk: r.risk,
              factors: r.factors,
              confidence: r.confidence,
              downtime_hours: r.downtime_hours,
            }}
          />
        </section>
      )}
      {tab === 7 && (
        <section>
          <p>
            {r.health === "Check data" ? "Verify sensor integrity. " : ""}
            {r.risk === "High"
              ? "Prioritise engineering review."
              : "Review scheduled work with engineering."}{" "}
            Verify resources and approved procedures.
          </p>
          <Link to={"/investigate/" + mid}>Investigate {mid} →</Link>
        </section>
      )}
    </>
  );
}
