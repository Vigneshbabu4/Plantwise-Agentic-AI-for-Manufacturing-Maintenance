import type { Row } from "../services/common";

export function DocumentEvidence({ data }: { data?: Row }) {
  if (!data) return null;
  const hits: Row[] = data.citations ?? [];
  return (
    <div
      style={{
        marginBlock: 12,
        borderLeft: "3px solid #7195b9",
        paddingLeft: 12,
        overflowWrap: "anywhere",
      }}
    >
      <strong>Document evidence</strong>
      <small style={{ display: "block" }}>
        {[data.mode, data.generation, data.manual].filter(Boolean).join(" · ")}
      </small>
      {data.summary && <p>{data.summary}</p>}
      {!hits.length && data.mode !== "Unavailable" && (
        <p>
          No matching passage found. Check the Knowledge Base for applicable
          references.
        </p>
      )}
      {hits.map((hit, i) => (
        <details key={i}>
          <summary>
            [{hit.ref ?? "D" + (i + 1)}] {hit.source} · p. {hit.page}
          </summary>
          <small>
            {[
              hit.status,
              hit.section,
              hit.version && "Version " + hit.version,
              hit.effective,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
          <blockquote style={{ whiteSpace: "pre-wrap", marginBlock: 8 }}>
            {hit.passage}
          </blockquote>
        </details>
      ))}
      {hits.length > 0 && (
        <small>
          Verify applicability with engineering. Classroom notes are simulation
          examples only.
        </small>
      )}
    </div>
  );
}
