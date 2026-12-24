import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { FileCheck2, UploadCloud, ArrowRight } from "lucide-react";
import {
  api,
  useData,
  Row,
  Loading,
  Panel,
  Table,
  label,
} from "../services/common";
import "./imports.css";

export function Imports() {
  const catalog = useData("updates"),
    meta = useData("plants");
  if (!catalog || !meta) return <Loading />;
  return <Release catalog={catalog} last={meta.last} />;
}
function Release({ catalog, last }: { catalog: Row; last: string }) {
  const next = new Date(last.slice(0, 7) + "-01T00:00:00Z");
  next.setUTCMonth(next.getUTCMonth() + 1);
  const min = next.toISOString().slice(0, 7);
  const [month, choose] = useState(min),
    [files, set] = useState<File[]>([]),
    [busy, wait] = useState(false),
    [report, show] = useState<Row>(),
    [error, warn] = useState("");
  const client = useQueryClient();
  const zip =
    files.length === 1 && files[0].name.toLowerCase().endsWith(".zip");
  const selected = Object.keys(catalog.tables).filter((name) =>
    files.some((f) => f.name === name + ".csv"),
  );
  async function submit() {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    form.set("month", month);
    if (report) form.set("confirm", report.token);
    warn("");
    wait(true);
    try {
      const result = await api("updates/monthly/release", form);
      show(result);
      if (result.published) {
        sessionStorage.removeItem("pwThread");
        set([]);
        await client.invalidateQueries();
      }
    } catch (e: any) {
      warn(e.message);
      show(undefined);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="release">
      {report?.published ? (
        <Panel title={report.month + " published"}>
          <p>
            All 14 datasets passed validation. Review the updated risk list and
            maintenance reminders.
          </p>
          <Link to="/chat" className="publish">
            Open Manager Chat <ArrowRight />
          </Link>
          <button
            onClick={() => {
              show(undefined);
              choose(min);
            }}
          >
            Prepare another month
          </button>
        </Panel>
      ) : (
        <>
          <Panel
            title="Monthly data"
            action={<small>Latest readings · {last}</small>}
          >
            <p>
              Choose a reporting month, validate all 14 files, then publish them
              together. Previewing leaves the dashboard unchanged.
            </p>
            <label>
              Reporting month{" "}
              <input
                disabled={busy}
                type="month"
                value={month}
                min={min}
                onChange={(e) => {
                  choose(e.target.value);
                  show(undefined);
                  warn("");
                }}
              />
            </label>
            <label className="drop">
              <UploadCloud />
              <strong>
                {zip
                  ? files[0].name
                  : selected.length + " of 14 CSV files selected"}
              </strong>
              <span>Select the CSVs together or use one ZIP archive.</span>
              <input
                type="file"
                multiple
                accept=".csv,.zip"
                disabled={busy}
                onChange={(e) => {
                  set(Array.from(e.target.files || []));
                  show(undefined);
                  warn("");
                }}
              />
            </label>
            <details>
              <summary>File names and CSV templates</summary>
              <p>
                Use stable IDs and IST timestamps with +05:30. Include new
                observations only. Use header-only files for unchanged tables.
                Schedules may include upcoming work. Maximum 25 MB per CSV, 100
                MB combined.
              </p>
              <div className="fileList">
                {Object.keys(catalog.tables).map((k) => (
                  <a
                    key={k}
                    download={k + ".csv"}
                    href={"/api/updates/" + k + "/template"}
                  >
                    {selected.includes(k) && <FileCheck2 />}
                    {k}.csv
                  </a>
                ))}
              </div>
            </details>
            {error && <p role="alert">{error}</p>}
            {report && (
              <>
                <h3>Preview · {report.month}</h3>
                <Table
                  rows={report.rows.map((r: Row) => ({
                    ...r,
                    dataset: label(r.dataset),
                  }))}
                  limit={14}
                />
              </>
            )}
            <button
              className="publish"
              disabled={busy || !files.length || month < min}
              onClick={submit}
            >
              {busy
                ? "Processing…"
                : report
                  ? "Publish " + month
                  : "Validate and preview"}{" "}
              <ArrowRight />
            </button>
          </Panel>
        </>
      )}
      <Panel title="Publication history">
        {catalog.history.length ? (
          <Table rows={catalog.history} />
        ) : (
          <p>No monthly uploads yet. Your original dataset is active.</p>
        )}
      </Panel>
    </div>
  );
}
