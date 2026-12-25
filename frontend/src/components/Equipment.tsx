import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Minus,
  Plus,
  RotateCcw,
  TriangleAlert,
  CheckCircle2,
  Info,
  Box,
} from "lucide-react";
import { Row, api, useScope, Panel, Loading, money } from "../services/common";
import "./equipment.css";
const colors: Record<string, string> = {
  High: "#d9273d",
  Medium: "#e28a08",
  Low: "#009875",
  Unassessed: "#64748b",
};
function Risk({ risk }: { risk: string }) {
  const Icon =
    risk === "High" ? TriangleAlert : risk === "Low" ? CheckCircle2 : Info;
  return (
    <span className={"eqRisk eq" + risk}>
      <Icon />
      {risk === "Unassessed" ? risk : risk + " risk"}
    </span>
  );
}
function Scene({ rows, mode }: { rows: Row[]; mode: string }) {
  const el = useRef<HTMLCanvasElement>(null),
    labels = useRef<HTMLDivElement>(null),
    view =
      useRef<ReturnType<typeof import("./EquipmentScene").mount>>(undefined);
  const [error, fail] = useState(false);
  const data = JSON.stringify(
    rows.map((r) => ({
      id: r.equipment_id || r.part_id,
      kind: r.equipment_type || r.part_name,
      color: colors[r.risk],
    })),
  );
  useEffect(() => {
    let stopped = false;
    fail(false);
    import("./EquipmentScene")
      .then(({ mount }) => {
        if (stopped || !el.current) return;
        view.current = mount(
          el.current,
          JSON.parse(data),
          mode,
          labels.current,
        );
      })
      .catch(() => {
        if (!stopped) fail(true);
      });
    return () => {
      stopped = true;
      view.current?.dispose();
      view.current = undefined;
    };
  }, [data, mode]);
  const thumb = mode === "thumb";
  return (
    <div
      className={"eqView eq-" + mode}
      style={
        mode === "machine"
          ? { borderBottom: "4px solid " + colors[rows[0].risk] }
          : undefined
      }
    >
      <canvas
        ref={el}
        aria-label={
          mode === "map"
            ? "3D plant layout"
            : (rows[0].equipment_type || rows[0].part_name) + " model"
        }
      />
      {error ? (
        <span className="eqError">
          <Box />
          {thumb ? rows[0].equipment_type : "3D unavailable · enable WebGL"}
        </span>
      ) : (
        <>
          {mode === "map" && (
            <div ref={labels} className="eqLabels">
              {rows.map((r) => (
                <Link
                  key={r.equipment_id}
                  aria-label={
                    r.equipment_id +
                    " " +
                    r.equipment_type +
                    ", " +
                    r.risk +
                    " risk"
                  }
                  title={r.equipment_type + " · " + r.risk + " · " + r.factors}
                  to={"/machines/" + r.equipment_id}
                  style={{ borderColor: colors[r.risk] }}
                >
                  {r.equipment_id} · {r.risk}
                </Link>
              ))}
            </div>
          )}
          {!thumb && (
            <div className="eqTools">
              {(
                [
                  ["in", Plus],
                  ["out", Minus],
                  ["reset", RotateCcw],
                ] as const
              ).map(([a, Icon]) => (
                <button
                  type="button"
                  key={a}
                  aria-label={a === "reset" ? "Reset view" : "Zoom " + a}
                  onClick={() => view.current?.command(a)}
                >
                  <Icon />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
function useRows(path: string) {
  return useQuery({
    queryKey: ["equipment", path],
    queryFn: async () => {
      const all: Row[] = [];
      for (let page = 1; ; page++) {
        const r = await api(path + "&size=100&page=" + page);
        all.push(...r.items);
        if (!r.items.length || all.length >= r.total) return all;
      }
    },
    staleTime: 10000,
  });
}
function Cards({ rows, full = true }: { rows: Row[]; full?: boolean }) {
  return (
    <div className="eqCards">
      {rows.map((r) => {
        const content = (
          <>
            <Scene mode="thumb" rows={[r]} />
            <div className="eqName">
              {r.equipment_id} · {r.equipment_type}
            </div>
            <small>
              {r.facility_id} · {r.model}
              {r.units != null ? " · " + r.units + " units" : ""}
            </small>
            <Risk risk={r.risk} />
          </>
        );
        const props = {
          className: "eqCard eqCard" + r.risk,
          style: { borderTopColor: colors[r.risk] },
          title: r.factors,
        };
        return full ? (
          <Link
            key={r.equipment_id}
            {...props}
            to={"/machines/" + r.equipment_id}
          >
            {content}
          </Link>
        ) : (
          <div key={r.equipment_id} {...props}>
            {content}
          </div>
        );
      })}
    </div>
  );
}
export function Equipment({ map = false }: { map?: boolean }) {
  const { plant } = useScope();
  const { data, error } = useRows("machines?plant=" + plant);
  const [risk, filter] = useState("All"),
    [index, page] = useState(0),
    [area, choose] = useState("");
  if (error) return <p>Equipment previews unavailable.</p>;
  if (!data) return <Loading />;
  const plants = Array.from(new Set(data.map((x) => x.facility_id))).sort();
  const selected = plants.includes(area) ? area : plants[0];
  const rows = data.filter((x) =>
    map ? x.facility_id === selected : risk === "All" || x.risk === risk,
  );
  rows.sort((a, b) => a.equipment_id.localeCompare(b.equipment_id));
  const offset = index >= rows.length ? 0 : index;
  return (
    <Panel
      title={map ? "Plant layout · 3D" : "Machine health explorer"}
      action={
        map ? (
          <select
            aria-label="Layout plant"
            value={selected}
            onChange={(e) => choose(e.target.value)}
          >
            {plants.map((p) => (
              <option key={p} value={p}>
                Plant {p.slice(1)}
              </option>
            ))}
          </select>
        ) : (
          <select
            aria-label="Filter machine risk"
            value={risk}
            onChange={(e) => {
              filter(e.target.value);
              page(0);
            }}
          >
            {["All", ...Object.keys(colors)].map((k) => (
              <option key={k} value={k}>
                {k === "All" ? "All risk levels" : k}
              </option>
            ))}
          </select>
        )
      }
    >
      {!rows.length ? (
        <p>No matching machines.</p>
      ) : map ? (
        <>
          <div className="eqFloorKey">
            <strong>
              Plant {selected.slice(1)} � {rows.length}{" "}
              {rows.length === 1 ? "machine" : "machines"}
            </strong>
            {Object.entries(colors).map(([level, color]) => {
              const total = rows.filter((r) => r.risk === level).length;
              return total ? (
                <span key={level}>
                  <i style={{ background: color }} />
                  {level} {total}
                </span>
              ) : null;
            })}
          </div>
          <Scene mode="map" rows={rows} />
          <small>
            Illustrative layout · Drag to rotate, scroll to zoom and select an
            ID to inspect the machine.
          </small>
        </>
      ) : (
        <>
          <Cards rows={rows.slice(offset, offset + 6)} />
          <div className="eqPages">
            <button disabled={!offset} onClick={() => page(offset - 6)}>
              Previous
            </button>
            {offset + 1}–{Math.min(offset + 6, rows.length)} of {rows.length}
            <button
              disabled={offset + 6 >= rows.length}
              onClick={() => page(offset + 6)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </Panel>
  );
}
export function MachineView({ r }: { r: Row }) {
  return (
    <Panel title="Machine model" action={<Risk risk={r.risk} />}>
      <div className="eqSplit">
        <Scene mode="machine" rows={[r]} />
        <div>
          <h3>
            {r.equipment_type} · {r.model}
          </h3>
          <p>
            {r.facility_id} · {r.status}
          </p>
          <b>Why this priority?</b>
          <p>{r.factors}</p>
          <b>Sensor coverage</b>
          <p>{r.confidence}</p>
          <small>
            Illustrative model · Drag to rotate or pinch to zoom. The ring shows
            inspection priority.
          </small>
        </div>
      </div>
    </Panel>
  );
}
export function PartView({ model = "" }: { model?: string }) {
  const { plant } = useScope();
  const { data, error } = useRows(
    "inventory?plant=" +
      (model ? "" : plant) +
      "&qmodel=" +
      encodeURIComponent(model),
  );
  const [selected, set] = useState(""),
    [query, search] = useState("");
  if (error) return <small>Parts preview unavailable.</small>;
  if (!data) return <Loading />;
  const list = data.filter((x) =>
    [x.part_id, x.part_name, x.compatible_model, x.facility_id]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const key = (r: Row) => r.facility_id + "-" + r.part_id;
  const item = list.find((x) => key(x) === selected) || list[0];
  return (
    <Panel title="Spare part explorer">
      <div className="eqSplit">
        <div className="eqPicker">
          <input
            aria-label="Search 3D parts"
            placeholder="Find a part, model or plant"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {item ? (
            <>
              <select
                aria-label="Preview spare part"
                value={key(item)}
                onChange={(e) => set(e.target.value)}
              >
                {list.map((x) => (
                  <option key={key(x)} value={key(x)}>
                    {x.part_id} · {x.part_name} · {x.facility_id}
                  </option>
                ))}
              </select>
              <h3>{item.part_name}</h3>
              <b>
                {item.available} available ·{" "}
                {item.available <= item.reorder_level
                  ? "Reorder needed"
                  : "In stock"}
              </b>
              <span>
                {item.compatible_model} · {money(item.unit_cost_inr)} per part
              </span>
              <small>
                {item.supplier_name} · {item.lead_time_days} days lead time
              </small>
            </>
          ) : (
            <p>No matching parts.</p>
          )}
        </div>
        {item && (
          <div>
            <Scene rows={[item]} mode="part" />
            <small>
              Illustrative geometry · Verify the part number before ordering.
            </small>
          </div>
        )}
      </div>
    </Panel>
  );
}
export function Allocation({ plan }: { plan: Row }) {
  const { full } = useScope();
  const machines = new Map<string, Row>();
  for (const s of plan.slots) {
    const prior = machines.get(s.machine);
    machines.set(s.machine, {
      equipment_id: s.machine,
      equipment_type: plan.order.kind,
      facility_id: s.plant,
      model: s.status,
      risk: s.risk,
      units: (prior?.units || 0) + s.units,
    });
  }
  return (
    <>
      <h3>Allocated machines · risk at planning</h3>
      <Cards rows={Array.from(machines.values())} full={full} />
    </>
  );
}
