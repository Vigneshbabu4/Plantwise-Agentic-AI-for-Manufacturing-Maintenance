import { Equipment, PartView } from "../components/Equipment";
import { ProductionSummary, Planner } from "./Fleet";
import { useState } from "react";
import { BookOpen } from "lucide-react";
import { Link } from "react-router-dom";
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
import { columns } from "./Overview";
export function Operations({ page }: { page: string }) {
  const { params, plant, full } = useScope();
  const [cap, set] = useState(""),
    [method, choose] = useState("priority"),
    [calendar, toggle] = useState(false);
  const plan = useData(
    full && ["budget", "planning"].includes(page)
      ? "planning?plant=" +
          plant +
          "&strategy=" +
          method +
          (cap ? "&cap=" + Math.max(0, Math.floor(Number(cap))) : "")
      : "",
  );
  const finance = useData(page === "budget" ? "finance?plant=" + plant : "");
  const data = useData(
    (
      {
        risk: "machines?size=100&plant=" + plant,
        predictive: "models",
        failures: "recurring?" + params,
        quality: "data-quality",
        plants: "dashboard/summary?" + params,
      } as Row
    )[page] || "",
  );
  const list = (title: string, path: string) => (
    <Panel title={title}>
      <Table key={path} path={path} />
    </Panel>
  );
  const planner = plan && (
    <Panel
      title="Proposed inspection slots"
      action={
        <button onClick={() => toggle(!calendar)}>
          {calendar ? "Priority list" : "Calendar"}
        </button>
      }
    >
      <div className="flex flex-wrap gap-3 items-center">
        <input
          type="number"
          min={0}
          placeholder="Optional cap · INR"
          value={cap}
          onChange={(e) => set(e.target.value)}
        />
        <select value={method} onChange={(e) => choose(e.target.value)}>
          <option value="priority">Risk first</option>
          <option value="economy">Lowest cost first</option>
        </select>
        <b>{money(plan.total_inr)} proposed</b>
      </div>
      <p>
        Overdue work first. Snapshot funding only. Recheck future funding,
        parts, certification, shifts and production before assignment. No slot
        is confirmed.
      </p>
      {calendar ? (
        <div className="calendar">
          {Array.from(
            new Set<string>(plan.rows.map((r: Row) => r.slot.slice(0, 10))),
          )
            .sort()
            .map((day) => (
              <article key={day}>
                <b>{day}</b>
                {plan.rows
                  .filter((x: Row) => x.slot.startsWith(day))
                  .map((x: Row) => (
                    <Link
                      key={x.equipment_id}
                      to={"/investigate/" + x.equipment_id}
                    >
                      {x.slot.slice(11, 16)} · {x.equipment_id}{" "}
                      <Value k="risk" v={x.risk} />
                    </Link>
                  ))}
              </article>
            ))}
        </div>
      ) : (
        <Table rows={plan.rows} />
      )}
      {plan.rows
        .filter((x: Row) => x.proposal === "Management review")
        .map((x: Row) => (
          <Link key={x.equipment_id} to={"/investigate/" + x.equipment_id}>
            Request management review for {x.equipment_id} ·{" "}
            {money(x.shortfall_inr)} shortfall
          </Link>
        ))}
    </Panel>
  );
  switch (page) {
    case "plants":
      return data ? (
        <>
          <div className="pair">
            <Panel title="Downtime · hours">
              <Plot rows={data.downtime} unit="Hours" />
            </Panel>
            <Panel title="Risk by machine">
              <Plot rows={data.risk} ring />
            </Panel>
          </div>
          <Equipment map key={plant} />
          {list("Plant equipment", "machines?" + params)}
        </>
      ) : (
        <Loading />
      );
    case "risk":
      return data ? (
        <>
          <section>
            <b>How priority is assigned</b>
            <p>
              High for overdue work, seven consecutive rising 15:00 temperature
              and vibration samples, or high criticality with repeated cause.
              Medium for either high criticality or a repeated cause alone.
              Otherwise low. Confidence covers flagged readings in the last
              seven days. No clearance for operation.
            </p>
          </section>
          <Panel title="Engineering review order">
            <Table
              rows={data.items}
              cols={columns + ",confidence,criticality,downtime_hours"}
            />
          </Panel>
        </>
      ) : (
        <Loading />
      );
    case "predictive":
      return data ? (
        <Panel title="Experimental · predictions withheld">
          <p>
            Seven-day horizon. Train through 24 Aug, test 1 Sep – 13 Dec 2026.
            Test performance does not support operational forecasts. Review the
            engineering queue instead.
          </p>
          <Table
            rows={data.map((x: Row) =>
              Object.fromEntries(
                Object.entries(x).map(([k, v]) => [
                  k,
                  typeof v === "number" ? +v.toFixed(4) : v,
                ]),
              ),
            )}
          />
          <Link to="/risk">Review rule-based priority →</Link>
          <div className="mt-6 border-t border-slate-200 pt-4">
            <h3>Learn how Plantwise builds these models</h3>
            <p>
              Follow the data cleaning, charts, X and y split, and model tests
              in Jupyter. To run the cells, open the notebook inside the
              Plantwise notebooks folder.
            </p>
            <a href="/api/notebooks/walkthrough" download>
              <BookOpen /> Download walkthrough (.ipynb)
            </a>
          </div>
        </Panel>
      ) : (
        <Loading />
      );
    case "failures":
      return (
        <>
          {data && (
            <Panel title="Recurring reported causes">
              <Table rows={data} />
            </Panel>
          )}
          {list("Breakdown log", "failures?" + params)}
        </>
      );
    case "planning":
      return (
        <>
          {planner}
          <Link to="/approvals">Review pending requests →</Link>
          {list("Maintenance schedule", "maintenance/schedules?plant=" + plant)}
        </>
      );
    case "budget":
      return finance ? (
        <>
          <Panel title="All recorded periods · INR">
            <Facts row={finance.total} />
            <Table rows={finance.plants} />
          </Panel>
          {planner}
          {list("Monthly utilisation", "budgets?plant=" + plant)}
        </>
      ) : (
        <Loading />
      );
    case "technicians":
      return (
        <>
          <p>
            Roster as of 20 December. Verify availability and qualifications
            before any future assignment.
          </p>
          {list("Technician roster", "technicians?plant=" + plant)}
        </>
      );
    case "inventory":
      return (
        <>
          <p>
            Available stock excludes reservations. Clear the plant filter for
            cross-plant checks.
          </p>
          <PartView key={plant} />
          {list("Stock by compatible model", "inventory?plant=" + plant)}
          {list("Purchase orders", "orders?plant=" + plant)}
        </>
      );
    case "production":
      return (
        <>
          <ProductionSummary />
          {!full && <Planner />}
          <p>
            Reassignment requires verification of compatibility, tooling,
            capacity and availability. Future coverage is unconfirmed.
          </p>
          {list("Production orders", "production?" + params)}
        </>
      );
    case "quality":
      return data ? (
        <>
          <Panel title="Sensor exceptions">
            <Table rows={data.flags} />
          </Panel>
          <Panel title="Source reconciliation">
            <Table rows={data.rows} limit={14} />
          </Panel>
        </>
      ) : (
        <Loading />
      );
  }
  return null;
}
