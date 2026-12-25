import { DocumentEvidence } from "../components/DocumentEvidence";
import { InvestigationModes } from "./Fleet";
import { useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { Send, Download, BookOpen, CheckCircle2 } from "lucide-react";
import {
  Panel,
  Table,
  Facts,
  Row,
  useScope,
  useData,
  Loading,
  api,
  label,
  Value,
} from "../services/common";
import { Plot } from "../components/charts/Plot";
import { Button } from "../components/ui/button";

function Downloads({ kind, id = "" }: { kind: string; id?: string }) {
  const { plant } = useScope();
  return (
    <div className="flex gap-3">
      {["pdf", "csv"].map((f) => (
        <a
          key={f}
          download
          href={
            "/api/export/" + kind + "." + f + "?plant=" + plant + "&id=" + id
          }
        >
          <Download />
          {f.toUpperCase()}
        </a>
      ))}
    </div>
  );
}
function Selector({ value, set }: { value: string; set: (x: string) => void }) {
  const list = useData("machines?size=100");
  return (
    <select
      aria-label="Machine context"
      value={value}
      onChange={(e) => set(e.target.value)}
    >
      {list?.items.map((r: Row) => (
        <option key={r.equipment_id} value={r.equipment_id}>
          {r.equipment_id} · {r.equipment_type}
        </option>
      ))}
    </select>
  );
}
function Evidence({ value }: { value: any }) {
  if (Array.isArray(value)) return <Table rows={value} />;
  if (value && typeof value === "object")
    return (
      <>
        <Facts
          row={Object.fromEntries(
            Object.entries(value).filter(([, v]) => typeof v !== "object"),
          )}
        />
        {Object.entries(value).map(([k, v]) =>
          v && typeof v === "object" ? (
            <div key={k}>
              <h3>{label(k)}</h3>
              <Evidence value={v} />
            </div>
          ) : null,
        )}
      </>
    );
  return <p>{String(value)}</p>;
}
export function Workflow({ page }: { page: string }) {
  const { id, mid } = useParams(),
    nav = useNavigate(),
    { notify, gemini, role } = useScope(),
    client = useQueryClient();
  const [machine, set] = useState(mid || "M001"),
    [busy, wait] = useState(false),
    [hits, show] = useState<Row>();
  const { register, handleSubmit, setValue } = useForm<{ question: string }>();
  const active = useData(id ? "investigations/" + id : "", !!id);
  const events = useData(
    id ? "investigations/" + id + "/events?state=" + (active?.state || "") : "",
    !!id && (!active || active.state === "Running"),
  );
  const records = useData(
    page === "knowledge"
      ? "knowledge"
      : page === "approvals"
        ? "approvals"
        : "reports",
  );
  const context = active?.machine || machine;
  async function submit(path: string, body: any) {
    wait(true);
    try {
      const r = await api(path, body);
      await client.invalidateQueries();
      if (path === "investigations") nav("/history/" + r.id);
      else if (path === "knowledge/search") show(r);
      else notify(r.state || "Document saved");
    } catch (e: any) {
      notify(e.message);
    } finally {
      wait(false);
    }
  }
  const prompt = (
    <form
      onSubmit={handleSubmit(({ question }) => {
        const parsed = z.string().trim().min(3).max(800).safeParse(question);
        if (!parsed.success)
          return notify("Enter a question of 3–800 characters");
        submit(page === "knowledge" ? "knowledge/search" : "investigations", {
          machine: context,
          question: parsed.data,
          ...(id ? { parent: id } : {}),
        });
      })}
      className="ask"
    >
      {!id && (
        <Selector
          value={machine}
          set={(value) => {
            set(value);
            show(undefined);
          }}
        />
      )}
      <input
        required
        {...register("question")}
        placeholder={
          page === "knowledge"
            ? "Search reference passages…"
            : id
              ? "Ask a follow-up…"
              : "Ask about equipment, parts or downtime…"
        }
      />
      <Button disabled={busy}>
        <Send />
        {page === "knowledge" ? "Search" : "Investigate"}
      </Button>
    </form>
  );
  if (page === "knowledge")
    return (
      <>
        <Panel title="Technical references">
          <p>
            Uploaded text is untrusted evidence. No manufacturer manuals were
            included in the source project.
          </p>
          {prompt}
          {hits && <Evidence value={hits} />}
        </Panel>
        <Panel title="Add reference">
          <form
            className="upload"
            onSubmit={(e) => {
              e.preventDefault();
              submit("knowledge/upload", new FormData(e.currentTarget));
            }}
          >
            <input required type="file" name="file" accept=".pdf,.txt,.md" />
            <select name="kind">
              {[
                "Manual",
                "Operating guideline",
                "Maintenance procedure",
                "Inspection procedure",
                "Safety policy",
                "Procurement policy",
                "Compatibility",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {[
              "category",
              "manufacturer",
              "model",
              "configuration",
              "version",
              "source",
              "section",
              "effective",
            ].map((k, i) => (
              <label key={k}>
                {label(k)}
                <input
                  type={k === "effective" ? "date" : "text"}
                  name={k}
                  required={i >= 4}
                />
              </label>
            ))}
            <select name="status">
              <option>Draft</option>
              <option>Approved</option>
              <option>Retired</option>
            </select>
            <Button disabled={busy}>Upload reference</Button>
          </form>
          <p>
            Exact model required for manuals. Only an administrator can mark
            evidence approved. Configuration-specific references are withheld
            until applicability is verified.
          </p>
        </Panel>
        <Panel title="Uploaded documents">
          <Table rows={records || []} />
        </Panel>
      </>
    );
  if (!records) return <Loading />;
  if (page === "approvals")
    return (
      <>
        <Panel title="Review requests">
          <p>
            Simulated review only. Decisions cannot release work, authorise
            operation or commit funds.
          </p>
          {!records.requests.length && <p>No requests yet</p>}
          {records.requests.map((r: Row) => (
            <details key={r.id}>
              <summary>
                {r.machine} · {r.question} <Value k="state" v={r.state} />
              </summary>
              <Link to={"/history/" + r.id}>View evidence · {r.id}</Link>
              {["Draft", "Pending", "Escalated"].includes(r.state) &&
                (role !== "Maintenance Engineer" || r.state === "Draft") && (
                  <form
                    className="ask"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      submit("approvals/" + r.id + "/" + f.get("action"), {
                        reviewer: f.get("reviewer"),
                        reason: f.get("reason"),
                        version: r.version,
                      });
                    }}
                  >
                    <input
                      required
                      name="reviewer"
                      placeholder="Reviewer name"
                    />
                    <input required name="reason" placeholder="Reason" />
                    <select name="action">
                      {(r.state === "Draft"
                        ? ["submit"]
                        : r.state === "Pending"
                          ? ["approve", "reject", "revise", "escalate"]
                          : ["approve", "reject", "revise"]
                      ).map((x) => (
                        <option key={x} value={x}>
                          {label(x)}
                        </option>
                      ))}
                    </select>
                    <Button disabled={busy}>Record decision</Button>
                  </form>
                )}
            </details>
          ))}
        </Panel>
        <Panel title="Decision log">
          <Table rows={records.audit} />
        </Panel>
      </>
    );
  const history = (
    <Panel
      title="Investigation history"
      action={<Link to="/investigate">New investigation</Link>}
    >
      {records.length === 0 && <p>No investigations yet</p>}
      {records.map((r: Row) => (
        <article key={r.id}>
          <Link to={"/history/" + r.id}>
            {r.machine} · {r.question}
          </Link>
          <Value k="state" v={r.state} />
          {page === "reports" && <Downloads kind="investigation" id={r.id} />}
        </article>
      ))}
    </Panel>
  );
  if (page === "reports")
    return (
      <>
        <Panel title="Download snapshot reports">
          {[
            "health",
            "risk",
            "recurring",
            "downtime",
            "expenditure",
            "technicians",
            "shortages",
            "management",
          ]
            .filter(
              (k) => role !== "Maintenance Engineer" || k !== "management",
            )
            .map((k) => (
              <article key={k}>
                <strong>{label(k)}</strong>
                <Downloads kind={k} />
              </article>
            ))}
        </Panel>
        {history}
      </>
    );
  if (page === "history" && !id) return history;
  if (!id) {
    const single = (
      <>
        <Panel title="What would you like to investigate?">
          <p>
            Select a machine, then type a question or pick one below. Fleet
            comparisons use all plants.
          </p>
          {gemini && (
            <p>
              <b>Gemini</b> receives your question and a short evidence summary.
              Leave private information out of your question.
            </p>
          )}
          {prompt}
          <div className="tabs">
            {[
              "Why is vibration increasing?",
              "Which machines need attention?",
              "Recurring failures in Plant B",
              "Check spare parts",
              "Which technician can inspect this machine?",
              "Plan within ₹3,00,000",
              "Compare downtime across plants",
            ].map((x) => (
              <button key={x} onClick={() => setValue("question", x)}>
                {x}
              </button>
            ))}
          </div>
        </Panel>
        {history}
      </>
    );
    return mid ? single : <InvestigationModes>{single}</InvestigationModes>;
  }
  if (!active) return <Loading />;
  return (
    <>
      <Panel
        title={context + " · " + active.question}
        action={<Value k="state" v={active.state} />}
      >
        {active.scope && active.scope !== "machine" && (
          <p>
            Scope · {active.plant} · {active.machine} is the reference machine
            for individual costs and resources.
          </p>
        )}
        {active.parent && (
          <Link to={"/history/" + active.parent}>Previous question</Link>
        )}
        <details open={active.state === "Running"}>
          <summary>Execution log · {id}</summary>
          <Table rows={events || []} limit={30} />
        </details>
        {active.summary && (
          <>
            {active.explanation && (
              <>
                <h3>Gemini explanation</h3>
                <p>{active.explanation}</p>
              </>
            )}
            <DocumentEvidence
              data={active.evidence?.retrieve_technical_documents?.evidence}
            />
            <h3>Recorded findings</h3>
            <p>{active.summary}</p>
            <p>{active.possible_explanations}</p>
            <Facts
              row={{
                scope: active.scope,
                mode: active.mode,
                risk_factors: active.risk_factors,
                historical_downtime_hours: active.historical_downtime_hours,
                historical_mean_hours_per_breakdown:
                  active.historical_estimate_hours_per_breakdown,
                estimated_cost_inr: active.estimated_cost_inr,
              }}
            />
            {active.evidence.analyse_sensor_trends && (
              <Plot
                rows={active.evidence.analyse_sensor_trends.evidence}
                field="Vibration (mm/s)"
              />
            )}
            <h3>{active.recommendation}</h3>
            <p>{active.unresolved}</p>
            {active.missing_tools.length > 0 && (
              <p>Missing evidence · {active.missing_tools.join(", ")}</p>
            )}
            <div className="flex gap-5 flex-wrap">
              <Downloads kind="investigation" id={id} />
              <Link to="/approvals">
                <CheckCircle2 />
                Request or review approval
              </Link>
            </div>
          </>
        )}
      </Panel>
      {active.evidence && (
        <Panel title="Supporting evidence">
          {Object.entries<Row>(active.evidence).map(([k, x]) => (
            <details
              key={k}
              open={[
                "check_spare_parts",
                "check_technician_availability",
                "detect_recurring_failures",
                "estimate_maintenance_cost",
                "retrieve_technical_documents",
              ].includes(k)}
            >
              <summary>
                <BookOpen /> {label(k)} · {x.source}
              </summary>
              <Evidence value={x.evidence} />
            </details>
          ))}
        </Panel>
      )}
      <section>{prompt}</section>
    </>
  );
}
