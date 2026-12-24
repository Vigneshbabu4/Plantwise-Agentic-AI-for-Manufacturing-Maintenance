import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Bell,
  Plus,
  Download,
  Upload,
} from "lucide-react";
import {
  api,
  Row,
  Panel,
  Table,
  Loading,
  useScope,
  label,
  money,
  Facts,
} from "../services/common";
import "./live.css";

export function useLive(plant = "") {
  return useQuery({
    queryKey: ["live", plant],
    queryFn: () => api("live?plant=" + encodeURIComponent(plant)),
    refetchInterval: 10000,
    retry: false,
  });
}
const active = (j: Row) =>
  !["Verified", "Rejected", "Posted", "Received"].includes(j.status);
const needs = (data: Row) => data.jobs.filter((j: Row) => j.actions.length);
const high = (data: Row) => data.latest.filter((r: Row) => r.risk === "High");
export function LiveStrip({ data }: { data: Row }) {
  if (!data) return null;
  return (
    <Link
      className="liveStrip"
      to={"/live?plant=" + (data.plants.length === 1 ? data.plants[0] : "")}
    >
      <Activity />
      <strong>Live operations</strong>
      <span>{needs(data).length} awaiting your action</span>
      <span>{high(data).length} high alerts</span>
      <span>
        {data.jobs.filter((j: Row) => j.status === "Verified").length} verified
        repairs
      </span>
      <ArrowRight />
    </Link>
  );
}
export function LiveBell({ data }: { data: Row }) {
  const count = data ? needs(data).length + high(data).length : 0;
  return (
    <Link
      className="liveBell"
      aria-label="Live notifications"
      to={
        "/live?tab=Inbox&plant=" +
        (data
          ? needs(data)[0]?.plant || high(data)[0]?.plant || data.plants[0]
          : "")
      }
    >
      <Bell />
      {count > 0 && <b>{count}</b>}
    </Link>
  );
}
const fields: Row = {
  Assign: ["technician"],
  Complete: ["hours", "used", "actual_inr", "temperature_c", "vibration_mm_s"],
  Verify: ["temperature_c", "vibration_mm_s"],
};
const captions: Row = {
  available: "On hand (before live reservations)",
  used: "Parts used",
  hours: "Hours worked",
  vibration_mm_s: "Vibration (mm/s)",
  temperature_c: "Temperature (°C)",
  quantity: "Quantity",
  estimate_inr: "Estimated cost (₹)",
  amount_inr: "Amount (₹)",
  actual_inr: "Total actual cost (₹)",
};
function Inputs({
  keys,
  data,
  p,
  initial = {},
  kind = "",
}: {
  keys: string[];
  data: Row;
  p: string;
  initial?: Row;
  kind?: string;
}) {
  const options: Row = {
    priority: ["Routine", "High", "Critical"],
    role: data.roles,
    machine: kind === "Machine" ? null : Object.keys(data.machines[p]),
    technician: data.technicians[p],
    part: Object.keys(data.parts[p] || {}),
  };
  return (
    <div className="liveGrid">
      {keys.map((k) => {
        const numeric =
          "temperature_c vibration_mm_s units downtime_hours available amount_inr quantity estimate_inr actual_inr hours used"
            .split(" ")
            .includes(k);
        const props = {
          "aria-label": captions[k] || label(k),
          name: k,
          required: !(k === "part" && kind === "Repair"),
          defaultValue:
            initial[k] ?? (k === "quantity" && kind === "Repair" ? "0" : ""),
        };
        return (
          <label key={k}>
            {captions[k] || label(k)}
            {options[k] ? (
              <select {...props}>
                <option value="">
                  {props.required ? "Choose…" : "No part required"}
                </option>
                {options[k].map((v: string) => (
                  <option key={v} value={v}>
                    {v}
                    {k === "part"
                      ? " · " + data.parts[p][v] + " available"
                      : k === "machine"
                        ? " · " + data.machines[p][v]
                        : ""}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...props}
                maxLength={k === "password" ? 256 : 500}
                autoComplete={k === "password" ? "new-password" : "off"}
                type={
                  numeric ? "number" : k === "password" ? "password" : "text"
                }
                step={
                  ["units", "quantity", "available", "used"].includes(k)
                    ? 1
                    : "0.01"
                }
                min={k === "temperature_c" ? -273.15 : 0}
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
function Decision({ job, data, run, busy }: Row) {
  const [action, set] = useState(job.actions[0]);
  return (
    <form
      key={action}
      onSubmit={(e) => {
        e.preventDefault();
        const { note, photo, ...fields } = Object.fromEntries(
          new FormData(e.currentTarget),
        );
        run(async () => {
          let encoded = "";
          if (photo instanceof File && photo.size) {
            if (photo.size > 2000000) throw Error("Choose a photo under 2 MB.");
            encoded = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onerror = () => reject(new Error("Could not read photo"));
              reader.onload = () =>
                resolve(String(reader.result).split(",")[1]);
              reader.readAsDataURL(photo);
            });
          }
          return api("live/items/" + job.id, {
            version: job.version,
            action,
            note,
            fields,
            photo: encoded,
          });
        });
      }}
    >
      <label>
        Next step
        <select value={action} onChange={(e) => set(e.target.value)}>
          {job.actions.map((a: string) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </label>
      <Inputs keys={fields[action] || []} data={data} p={job.plant} />
      {action === "Complete" && (
        <label>
          Repair photo (optional, 2 MB)
          <input type="file" name="photo" accept="image/png,image/jpeg" />
        </label>
      )}
      {action === "Verify" && (
        <p>
          Enter independent readings. Abnormal or unassessed readings return the
          job to the technician.
        </p>
      )}
      <label>
        Decision or work notes
        <input
          required
          name="note"
          placeholder="Record your findings, schedule or reason"
          maxLength={500}
        />
      </label>
      <button className="livePrimary" disabled={busy}>
        {action}
      </button>
    </form>
  );
}
function Queue({ data, jobs, run, busy }: Row) {
  const [filter, set] = useState("All");
  return (
    <Panel
      title="Requests & approvals"
      action={
        <select
          aria-label="Filter requests"
          value={filter}
          onChange={(e) => set(e.target.value)}
        >
          {["All", "My actions", "Open", "Closed"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      }
    >
      {!jobs.length && <p>No requests here yet.</p>}
      {jobs
        .filter(
          (x: Row) =>
            filter === "All" ||
            (filter === "My actions"
              ? x.actions.length
              : active(x) === (filter === "Open")),
        )
        .map((j: Row) => {
          const { id, plant, kind, status, actions, version, checks, ...info } =
            j;
          return (
            <details key={id} className="liveJob">
              <summary>
                <span>
                  #{id} · {plant} · {kind} {j.machine || j.part}
                </span>
                <b>{status}</b>
                {actions.length > 0 && <em>Action needed</em>}
              </summary>
              {checks.length > 0 && <p>✓ {checks.join(" · ")}</p>}
              <Facts row={info} />
              {j.photos?.map((n: number) => (
                <a
                  className="liveLink"
                  key={n}
                  href={"/api/live/items/" + id + "/photo/" + n}
                  target="_blank"
                  rel="noreferrer"
                >
                  Repair photo #{n}
                </a>
              ))}
              <Table
                rows={data.logs.filter((l: Row) => l.item === id)}
                cols="created,actor,action,note"
              />
              {actions.length > 0 && (
                <Decision
                  key={version}
                  job={j}
                  data={data}
                  busy={busy}
                  run={run}
                />
              )}
            </details>
          );
        })}
    </Panel>
  );
}
function Entry({ data, p, run, busy, initial, reset }: Row) {
  const [query] = useSearchParams();
  const repair = query.get("repair");
  const [kind, choose] = useState(
    initial?.kind ||
      (repair && data.forms.Repair ? "Repair" : Object.keys(data.forms)[0]),
  );
  const [preview, show] = useState<Row[]>([]);
  const keys = data.forms[kind];
  const submit = (records: Row[], source = "Manual") =>
    run(
      () =>
        api("live/submit", {
          kind,
          records,
          source,
          plant: p,
          edit: initial?.id,
          version: initial?.version,
        }),
      reset,
    );
  return (
    <Panel
      title={
        initial ? "Correct record #" + initial.id : "Add data or request work"
      }
    >
      <label>
        Record type
        <select
          disabled={!!initial}
          value={kind}
          onChange={(e) => {
            choose(e.target.value);
            show([]);
          }}
        >
          {Object.keys(data.forms).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <form
        key={kind}
        onSubmit={(e) => {
          e.preventDefault();
          submit([Object.fromEntries(new FormData(e.currentTarget))]);
        }}
      >
        <Inputs
          keys={keys}
          data={data}
          p={p}
          initial={
            initial || (kind === "Repair" && repair ? { machine: repair } : {})
          }
          kind={kind}
        />
        <button className="livePrimary" disabled={busy}>
          <Plus />
          {initial ? "Save correction" : "Submit " + kind.toLowerCase()}
        </button>
      </form>
      {data.forms.Machine && !initial && (
        <details className="liveJob">
          <summary>
            <Upload />
            Import CSV or Excel
          </summary>
          <p>
            Use these columns in the first row. Up to 250 records, 2 MB.
            Readings use submission time.
          </p>
          <a
            className="liveLink"
            href={
              "data:text/csv;charset=utf-8," +
              encodeURIComponent(keys.join(",") + "\r\n")
            }
            download={kind + ".csv"}
          >
            <Download />
            Download {kind} template
          </a>
          <input
            aria-label="Import data"
            type="file"
            accept=".csv,.xlsx"
            disabled={busy}
            onChange={(e) => {
              show([]);
              const f = e.target.files?.[0];
              if (!f) return;
              const body = new FormData();
              body.set("file", f);
              body.set("kind", kind);
              body.set("plant", p);
              run(() => api("live/preview", body), show, true);
              e.target.value = "";
            }}
          />
          {preview.length > 0 && (
            <>
              <Table rows={preview} />
              <button
                disabled={busy}
                className="livePrimary"
                onClick={() => submit(preview, "Upload")}
              >
                Import {preview.length} rows
              </button>
            </>
          )}
        </details>
      )}
    </Panel>
  );
}

export function Live() {
  const { role, notify } = useScope();
  const [query, setQuery] = useSearchParams();
  const plant = query.get("plant") || "";
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [employeeRole, assign] = useState(""),
    [initial, edit] = useState<Row>();
  const client = useQueryClient();
  const { data: all } = useLive();
  const { data, error: problem } = useLive(plant || all?.plants[0] || "");
  if (problem) throw problem;
  if (!data || !all) return <Loading />;
  const p = data.plants[0];
  const forms = Object.keys(data.forms);
  const tabs = [
    "Overview",
    "Inbox",
    "Requests",
    ...(forms.length ? ["Add data"] : []),
    "Records",
    "Activity",
    ...(role === "Administrator" ? ["Employees"] : []),
  ];
  const tab = query.get("tab") || tabs[0];
  function go(next: string) {
    fail("");
    edit(undefined);
    setQuery({ tab: next, plant: p });
  }
  async function run(
    work: () => Promise<any>,
    then?: (x: any) => void,
    preview = false,
  ) {
    wait(true);
    fail("");
    try {
      const response = await work();
      if (!preview) {
        await client.invalidateQueries({ queryKey: ["live"] });
        notify("Saved successfully");
      }
      then?.(response);
    } catch (e: any) {
      fail(e.message);
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  const actionable = needs(data);
  const alerts = high(data);
  const verified = data.jobs.filter((j: Row) => j.status === "Verified");
  const latest = (
    <Panel title="Latest readings">
      <p>
        High means above the historical 99th percentile for either sensor.
        Review flags other unusual patterns with Isolation Forest. These are
        alerts, not failure probabilities or operating clearance.
      </p>
      <Table
        rows={data.latest}
        cols="machine,plant,temperature_c,vibration_mm_s,risk,created"
        search
      />
    </Panel>
  );
  return (
    <div className="live">
      <div className="liveTabs">
        {tabs.map((t) => (
          <button
            key={t}
            disabled={busy}
            className={tab === t ? "selected" : ""}
            onClick={() => go(t)}
          >
            {t}
            {t === "Inbox"
              ? " (" + (actionable.length + alerts.length) + ")"
              : ""}
          </button>
        ))}
        <select
          aria-label="Operations plant"
          disabled={busy}
          value={p}
          onChange={(e) => {
            setQuery({ tab, plant: e.target.value });
            edit(undefined);
            fail("");
          }}
        >
          {all.plants.map((x: string) => (
            <option key={x} value={x}>
              Plant {x.slice(1)} ·{" "}
              {
                needs(all)
                  .concat(high(all))
                  .filter((r: Row) => r.plant === x).length
              }{" "}
              alerts
            </option>
          ))}
        </select>
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === "Overview" && (
        <>
          <div className="liveStats">
            {Object.entries({
              "High alerts": alerts.length,
              "Under maintenance": data.jobs.filter((j: Row) =>
                ["In progress", "Review", "Waiting for parts"].includes(
                  j.status,
                ),
              ).length,
              "Open requests": data.jobs.filter(active).length,
              "Verified repairs": verified.length,
              ...(data.totals[0].available_inr != null
                ? { "Available budget": money(data.totals[0].available_inr) }
                : {}),
              ...(data.totals[0].units != null
                ? { "Units produced": data.totals[0].units }
                : {}),
            }).map(([k, v]) => (
              <div key={k}>
                <span>{k}</span>
                <strong>{v as string}</strong>
              </div>
            ))}
          </div>
          {forms.length > 0 && (
            <button className="livePrimary" onClick={() => go("Add data")}>
              <Plus />
              Add data or request work
            </button>
          )}
          {(data.forms.Reading || role === "Plant Manager") && latest}
          {data.parts[p] && (
            <Panel title="Available parts">
              <Table
                search
                rows={Object.entries(data.parts[p]).map(
                  ([part, available]) => ({ part, available }),
                )}
              />
            </Panel>
          )}
          <Panel title="Recent activity">
            <Table rows={data.logs.slice(0, 6)} />
          </Panel>
        </>
      )}
      {tab === "Inbox" && alerts.length > 0 && (
        <Panel title="High sensor alerts">
          <Table
            rows={alerts}
            cols="machine,temperature_c,vibration_mm_s,created"
          />
        </Panel>
      )}
      {["Inbox", "Requests"].includes(tab) && (
        <Queue
          key={tab + p}
          jobs={tab === "Inbox" ? actionable : data.jobs}
          data={data}
          busy={busy}
          run={run}
        />
      )}
      {tab === "Inbox" && (
        <Panel title="Recent updates">
          <Table rows={data.logs.slice(0, 12)} />
        </Panel>
      )}
      {tab === "Add data" && forms.length > 0 && (
        <Entry
          key={p}
          data={data}
          p={p}
          initial={initial}
          busy={busy}
          run={run}
          reset={() => go("Records")}
        />
      )}
      {tab === "Records" && (
        <Panel title="Operational records">
          <Table
            rows={data.items}
            cols="id,kind,plant,machine,part,author,status,created,source"
            search
          />
          <label>
            View or correct a record
            <select
              value={initial?.id || ""}
              onChange={(e) =>
                edit(data.items.find((x: Row) => x.id === +e.target.value))
              }
            >
              <option value="">Choose a record…</option>
              {data.items.map((x: Row) => (
                <option value={x.id} key={x.id}>
                  #{x.id} · {x.kind} {x.machine || x.part}
                </option>
              ))}
            </select>
          </label>
          {initial && (
            <>
              <Facts row={initial} />
              {(role === "Administrator" || initial.author === data.actor) &&
                !initial.source.startsWith("Repair #") &&
                [
                  "Reading",
                  "Inspection",
                  "Production",
                  "Expense",
                  "Supplier",
                ].includes(initial.kind) && (
                  <button
                    className="livePrimary"
                    onClick={() => setQuery({ tab: "Add data", plant: p })}
                  >
                    Correct record
                  </button>
                )}
            </>
          )}
        </Panel>
      )}
      {tab === "Activity" && (
        <Panel title="Activity & upload history">
          <Table rows={data.logs} search />
        </Panel>
      )}
      {tab === "Employees" && role === "Administrator" && (
        <Panel title="Register an employee">
          {data.named ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                run(
                  () =>
                    api("live/employees", {
                      ...Object.fromEntries(new FormData(form)),
                      plant: p,
                      role: employeeRole,
                    }),
                  () => {
                    form.reset();
                    assign("");
                  },
                );
              }}
            >
              <label>
                Assigned role
                <select
                  required
                  value={employeeRole}
                  onChange={(e) => assign(e.target.value)}
                >
                  <option value="">Choose role</option>
                  {data.roles.map((r: string) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
              <Inputs
                data={data}
                p={p}
                keys={[
                  "employee",
                  "password",
                  ...(employeeRole === "Technician" ? ["technician"] : []),
                ]}
              />
              <p>
                Use at least 12 characters for the password. Administrators
                cover all plants. Other roles use the selected plant.
              </p>
              <button className="livePrimary" disabled={busy}>
                Create account
              </button>
            </form>
          ) : (
            <p>
              Demo mode. Run{" "}
              <code>.\\.semantic\\Scripts\\python.exe -m backend.enrol</code> in
              the project terminal to create the first administrator and switch
              to employee sign-in.
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}
