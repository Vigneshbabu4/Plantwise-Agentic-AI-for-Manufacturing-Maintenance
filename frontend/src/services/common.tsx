import { useState, createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  SortingState,
} from "@tanstack/react-table";
import { ChevronLeft, ChevronRight, ArrowUpDown, Search } from "lucide-react";
export type Row = Record<string, any>;
export const Context = createContext<Row>({});
export const useScope = () => useContext(Context);
export async function api(path: string, body?: any) {
  const form = body instanceof FormData;
  const res = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    body: form ? body : JSON.stringify(body),
    headers: {
      ...(!form && body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (res.status === 401 && location.pathname !== "/login")
    location.replace("/login");
  const data = await res.json();
  if (!res.ok)
    throw Error(
      typeof data.detail === "string"
        ? data.detail
        : "Request failed. Check the inputs.",
    );
  return data;
}
export function useData(path: string, interval = false) {
  const r = useQuery({
    queryKey: [path],
    queryFn: () => api(path),
    enabled: !!path,
    refetchInterval: interval
      ? (q) =>
          q.state.data?.state && q.state.data.state !== "Running" ? false : 1200
      : false,
    retry: false,
  });
  if (r.error) throw r.error;
  return r.data;
}
export const money = (n: number) => "₹" + n.toLocaleString("en-IN");
export const label = (s: string) =>
  s
    .replaceAll("_", " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/Inr/g, "INR")
    .replace("DegC", "°C")
    .replace("Mm/S", "mm/s");
export function Value({ v, k = "" }: { v: any; k?: string }) {
  if (v == null) return <>—</>;
  if (typeof v === "object") return <>{JSON.stringify(v)}</>;
  if (k.endsWith("inr")) return <>{money(v)}</>;
  if (k === "created" && typeof v === "string")
    return (
      <>
        {new Date(v).toLocaleString("en-GB", { timeZone: "Asia/Kolkata" })} IST
      </>
    );
  if (/^P[ABC]$/.test(v)) return <>Plant {v[1]}</>;
  if (/T\d\d:\d\d:/.test(v)) return <>{v.slice(0, 16).replace("T", " ")}</>;
  if (
    [
      "risk",
      "health",
      "status",
      "priority",
      "state",
      "availability_as_of_dec20",
      "work",
    ].includes(k)
  )
    return <span className={"tag " + String(v).split(" ")[0]}>{v}</span>;
  return <>{String(v)}</>;
}
export function Panel({
  title,
  children,
  action,
}: {
  title: string;
  children: any;
  action?: any;
}) {
  return (
    <section>
      <div className="panelhead">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Loading() {
  return (
    <div className="animate-pulse h-36 rounded-xl bg-slate-100" role="status">
      Loading records…
    </div>
  );
}
export function Table({
  rows,
  path,
  cols,
  limit = 8,
  search = false,
}: {
  rows?: Row[];
  path?: string;
  cols?: string;
  limit?: number;
  search?: boolean;
}) {
  const [q, setQ] = useState(""),
    [sort, setSort] = useState<SortingState>([]),
    [page, setPage] = useState(0);
  const nav = useNavigate();
  const { full } = useScope();
  const result = useData(
    path
      ? path +
          (path.includes("?") ? "&" : "?") +
          new URLSearchParams({
            page: String(page + 1),
            size: String(limit),
            sort: sort[0]?.id || "",
            desc: String(!!sort[0]?.desc),
            q,
          })
      : "",
  );
  const data: Row[] = rows || result?.items || [];
  const keys = cols
    ? cols.split(",")
    : Array.from(new Set(data.flatMap(Object.keys)));
  const table = useReactTable<Row>({
    data,
    columns: keys.map((k) => ({
      id: k,
      accessorFn: (r) => r[k],
      header: label(k),
      cell: (c) => <Value v={c.getValue()} k={k} />,
    })),
    state: { sorting: sort, pagination: { pageIndex: page, pageSize: limit } },
    autoResetPageIndex: false,
    onSortingChange: (v) => {
      setSort(v);
      setPage(0);
    },
    manualPagination: !!path,
    manualSorting: !!path,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });
  const total = result?.total ?? data.length;
  return (
    <>
      {(search || path) && (
        <label className="search">
          <Search />
          <input
            placeholder="Filter records…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(0);
            }}
          />
        </label>
      )}
      {path && !result ? (
        <Loading />
      ) : !data.length ? (
        <p>No matching records</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {table.getHeaderGroups()[0].headers.map((h) => (
                  <th key={h.id}>
                    <button onClick={h.column.getToggleSortingHandler()}>
                      {String(h.column.columnDef.header)}
                      {h.column.getIsSorted() ? (
                        h.column.getIsSorted() === "asc" ? (
                          " ↑"
                        ) : (
                          " ↓"
                        )
                      ) : (
                        <ArrowUpDown size={11} />
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.getRowModel().rows.map((r) => (
                <tr
                  key={r.id}
                  className={full && r.original.equipment_id ? "click" : ""}
                  onClick={() =>
                    full &&
                    r.original.equipment_id &&
                    nav("/machines/" + r.original.equipment_id)
                  }
                >
                  {r.getVisibleCells().map((c) => (
                    <td key={c.id}>
                      {flexRender(c.column.columnDef.cell, c.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > limit && (
        <footer>
          {page * limit + 1}–{Math.min((page + 1) * limit, total)} of {total}
          <button
            aria-label="Previous"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          <button
            aria-label="Next"
            disabled={(page + 1) * limit >= total}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </footer>
      )}
    </>
  );
}
export function Facts({ row }: { row: Row }) {
  return (
    <div className="facts">
      {Object.entries(row).map(([k, v]) => (
        <div key={k}>
          <small>{label(k)}</small>
          <strong>
            <Value k={k} v={v} />
          </strong>
        </div>
      ))}
    </div>
  );
}
