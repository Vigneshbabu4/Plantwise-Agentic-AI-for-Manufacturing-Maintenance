import { DocumentEvidence } from "../components/DocumentEvidence";
import { Allocation } from "../components/Equipment";
import { useState, ReactNode } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardList,
  Factory,
  CalendarDays,
  CheckCircle2,
  ArrowRight,
  ScanSearch,
} from "lucide-react";
import { Panel, Row, api, useScope, Loading, Table } from "../services/common";
import "./fleet.css";
const path = "production/plans";
const day = (base: string, i: number) =>
  new Date(Date.parse(base) + 86400000 * i).toISOString().slice(0, 10);
function usePlans() {
  const q = useQuery({
    queryKey: [path],
    queryFn: () => api(path),
    refetchInterval: 10000,
  });
  if (q.error) throw q.error;
  return q.data;
}
export function InvestigationModes({ children }: { children: ReactNode }) {
  const [fleet, set] = useState(true);
  return (
    <>
      <div className="fleetModes">
        <button aria-pressed={fleet} onClick={() => set(true)}>
          <Factory />
          Production planner
        </button>
        <button aria-pressed={!fleet} onClick={() => set(false)}>
          <ScanSearch />
          Single machine
        </button>
      </div>
      {fleet ? <Planner /> : children}
    </>
  );
}
function Timeline({ plan }: { plan: Row }) {
  const days = Array.from(
    {
      length:
        1 +
        Math.round(
          (Date.parse(plan.order.end) - Date.parse(plan.order.start)) /
            86400000,
        ),
    },
    (_, i) => day(plan.order.start, i),
  );
  const machines = Array.from(
    new Set<string>(plan.slots.map((s: Row) => s.machine)),
  );
  const slots = new Map<string, Row>(
    plan.slots.map((s: Row) => [s.machine + s.day, s]),
  );
  return (
    <div className="shiftView">
      <b>Shift timeline · planned units</b>
      <div className="shiftScroll">
        <div
          className="shiftGrid"
          style={{
            gridTemplateColumns:
              "84px repeat(" + days.length + ",minmax(76px,1fr))",
          }}
        >
          <strong>Machine</strong>
          {days.map((d) => (
            <span key={d}>
              {new Date(d).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                timeZone: "UTC",
              })}
            </span>
          ))}
          {machines.map((m) => (
            <div key={m} style={{ display: "contents" }}>
              <strong>{m}</strong>
              {days.map((d) => {
                const slot = slots.get(m + d);
                return (
                  <span
                    key={d}
                    title={
                      slot
                        ? m +
                          " · " +
                          d +
                          " · " +
                          slot.units +
                          " of " +
                          slot.capacity +
                          " estimated units"
                        : "No allocation"
                    }
                    style={
                      slot
                        ? {
                            background:
                              "linear-gradient(to right,#b5e9da " +
                              (100 * slot.units) / slot.capacity +
                              "%,#e4f7f3 0%)",
                          }
                        : {}
                    }
                  >
                    {slot?.units ?? "–"}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <small>
        The filled portion shows how much of the estimated shift capacity this
        order uses. A dash means no allocation.
      </small>
    </div>
  );
}
export function ProductionSummary() {
  const data = usePlans(),
    { plant, allowed } = useScope();
  if (!data) return null;
  const slots = data.records
    .filter((r: Row) => r.status === "Approved")
    .flatMap((r: Row) =>
      r.slots.map((x: Row) => ({ ...x, plan: r.id, request: r.order.goal })),
    )
    .filter((x: Row) => !plant || x.plant === plant)
    .sort((a: Row, b: Row) => a.day.localeCompare(b.day));
  if (!slots.length) return null;
  return (
    <Panel
      title="Approved production"
      action={
        allowed("investigate") ? (
          <Link to="/investigate">
            Open planner <ArrowRight />
          </Link>
        ) : null
      }
    >
      <div className="fleetStats">
        <strong>
          {slots.reduce((n: number, x: Row) => n + x.units, 0).toLocaleString()}{" "}
          planned units
        </strong>
        <span>{new Set(slots.map((x: Row) => x.machine)).size} machines</span>
        <span>{slots.length} reserved shifts</span>
        <span>From {slots[0].day}</span>
      </div>
      <details>
        <summary>View allocations · 08:00–16:00 IST</summary>
        <Table rows={slots} cols="plan,day,plant,machine,units,request" />
      </details>
    </Panel>
  );
}
export function Planner() {
  const data = usePlans(),
    client = useQueryClient(),
    { gemini } = useScope();
  const [id, select] = useState<number>(),
    [busy, set] = useState(""),
    [error, warn] = useState("");
  if (!data) return <Loading />;
  const p = data.records.find((r: Row) => r.id === id) || data.records[0];
  const min = day(data.last, 1);
  async function run(action: string, body: Row = {}) {
    set(action);
    warn("");
    try {
      const result = await api(
        action === "build" ? path : path + "/" + p.id + "/" + action,
        body,
      );
      select(result.id);
      await client.invalidateQueries({ queryKey: [path] });
    } catch (e: any) {
      warn(e.message);
    } finally {
      set("");
    }
  }
  const approved = p?.status === "Approved";
  const steps = [
    [
      ClipboardList,
      "Work request",
      p ? p.order.units + " units" : "Describe the order",
    ],
    [
      Factory,
      "Fleet check",
      p
        ? p.checked + " checked · " + p.excluded.length + " excluded"
        : "Risk & repairs",
    ],
    [
      CalendarDays,
      "Allocation",
      p
        ? p.slots.length + " shifts · " + p.blocked + " blocked"
        : "Check availability",
    ],
    [CheckCircle2, "Decision", p?.status || "Awaiting plan"],
  ] as const;
  return (
    <div className="fleet">
      <Panel
        title="Plan upcoming production"
        action={
          <span className="fleetBadge">
            {gemini ? "Gemini + rules" : "Rules mode"}
          </span>
        }
      >
        <p>
          Describe the order and choose the required machine type. The planner
          compares all matching machines. Quantity, dates and equipment fields
          control the schedule.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const v = Object.fromEntries(new FormData(e.currentTarget));
            run("build", { ...v, units: Number(v.units) });
          }}
        >
          <label>
            Production request
            <input
              name="goal"
              placeholder="Example: Produce 300 pump housings as early as possible"
              required
              minLength={3}
              maxLength={500}
            />
          </label>
          <div className="fleetInputs">
            <label>
              Equipment type
              <select name="kind" required defaultValue="">
                <option value="">Choose type</option>
                {data.types.map((k: string) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Quantity
              <input
                type="number"
                name="units"
                min={1}
                max={10000000}
                placeholder="Units"
                required
              />
            </label>
            <label>
              Facility
              <select name="plant">
                {!data.scope && <option value="">All plants</option>}
                {data.plants.map((k: string) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Start
              <input
                name="start"
                type="date"
                required
                min={min}
                defaultValue={min}
              />
            </label>
            <label>
              Deadline
              <input
                name="end"
                type="date"
                required
                min={min}
                defaultValue={day(data.last, 7)}
              />
            </label>
          </div>
          <div className="fleetActions">
            <button disabled={!!busy} className="fleetGo">
              {busy === "build" ? "Checking fleet…" : "Generate plan"}{" "}
              <ArrowRight />
            </button>
            <small>
              Up to 31 days · Snapshot {data.last}.{" "}
              {gemini &&
                "Gemini receives the request to select a planning preference."}
            </small>
          </div>
        </form>
      </Panel>
      {error && <p role="alert">{error}</p>}
      <Panel
        title="Investigation flow"
        action={
          p && (
            <select
              aria-label="Saved plans"
              value={p.id}
              disabled={!!busy}
              onChange={(e) => {
                select(+e.target.value);
                warn("");
              }}
            >
              {data.records.map((x: Row) => (
                <option key={x.id} value={x.id}>
                  #{x.id} · {x.order.kind} · {x.status}
                </option>
              ))}
            </select>
          )
        }
      >
        <div
          className={
            "fleetSteps " + (busy === "build" ? "working" : p ? "done" : "")
          }
        >
          {steps.map(([Icon, name, text], i) => (
            <div key={name}>
              <Icon />
              <b>{name}</b>
              <small>{busy === "build" ? "Processing…" : text}</small>
              {i < 3 && <ArrowRight />}
            </div>
          ))}
        </div>
        {p && busy !== "build" && (
          <>
            <h3>
              Plan #{p.id} · {p.order.goal}
            </h3>
            <p>
              {p.order.kind} · {p.order.plant || "All plants"} · {p.order.start}{" "}
              to {p.order.end} · {p.source} selected “{p.method}”
            </p>
            <DocumentEvidence data={p.documents} />
            <div className="fleetStats">
              <strong>
                {p.order.units - p.shortfall} / {p.order.units} units planned
              </strong>
              <span>
                {new Set(p.slots.map((x: Row) => x.machine)).size} machines
              </span>
              <span>
                {p.slots.length
                  ? "Finish " + p.slots.at(-1).day
                  : "No available shifts"}
              </span>
            </div>
            {p.slots.length > 0 && (
              <>
                <Allocation plan={p} />
                <Timeline plan={p} />
              </>
            )}
            {p.slots.length > 0 && (
              <Table
                key={p.id}
                rows={p.slots}
                cols="day,plant,machine,status,risk,capacity,units"
              />
            )}
            {p.excluded.length > 0 && (
              <details>
                <summary>
                  Why {p.excluded.length} machines were excluded
                </summary>
                <Table rows={p.excluded} />
              </details>
            )}
            <p>
              Each booking reserves 08:00–16:00 IST. Capacity uses the median
              hourly output of up to 30 completed records × 8 hours. Confirm
              tooling, product compatibility and staffing before approving this
              simulation.
            </p>
            {p.shortfall > 0 && (
              <p role="alert">
                {p.shortfall} units uncovered. Extend the deadline or reduce
                quantity and generate a new plan.
              </p>
            )}
            {p.status === "Pending" &&
              (data.can_approve ? (
                <div className="fleetActions">
                  <button
                    className="fleetGo"
                    disabled={!!busy}
                    onClick={() => run("approve")}
                  >
                    <CheckCircle2 />
                    Approve plan
                  </button>
                  <button disabled={!!busy} onClick={() => run("reject")}>
                    Reject plan
                  </button>
                </div>
              ) : (
                <p>Waiting for Plant Manager or Administrator approval.</p>
              ))}
            {p.decisions?.map((x: Row) => (
              <p key={x.at}>
                {x.action} · {x.by} · {new Date(x.at).toLocaleString()}
              </p>
            ))}
            {approved && (
              <div className="fleetActions">
                <Link to={data.can_approve ? "/dashboard" : "/production"}>
                  {data.can_approve
                    ? "View updated dashboard"
                    : "View production schedule"}{" "}
                  <ArrowRight />
                </Link>
                {data.can_approve && (
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      if (confirm("Cancel this plan and release its shifts?"))
                        run("cancel");
                    }}
                  >
                    Cancel plan
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
