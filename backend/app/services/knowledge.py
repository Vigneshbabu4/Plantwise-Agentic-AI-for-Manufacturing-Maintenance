from ..services import data as live
from .data import *
from ..core.state import *
from fastapi import APIRouter, UploadFile, File, Form, Depends
from pydantic import BaseModel, Field
from typing import Literal
import re, io
from threading import Lock

router = APIRouter(prefix="/api/knowledge")


class Search(BaseModel):
    machine: str
    question: str = Field(min_length=2, max_length=800)


@router.get("")
def documents():
    return [
        dict(id=r["id"], **json.loads(r["metadata"]))
        for r in fetch("select id,metadata from docs")
    ]


@router.post("/upload")
def upload(
    file: UploadFile = File(),
    category: str = Form(""),
    manufacturer: str = Form(""),
    model: str = Form(""),
    configuration: str = Form(""),
    version: str = Form(),
    effective: date = Form(),
    section: str = Form(),
    source: str = Form(),
    kind: str = Form(),
    status: Literal["Approved", "Draft", "Retired"] = Form("Draft"),
    user=Depends(actor),
):
    if user[0] not in [
        "Administrator",
        "Maintenance Manager",
        "Maintenance Engineer",
    ] or (status == "Approved" and user[0] != "Administrator"):
        raise HTTPException(403, "Administrator key required for approved references")
    if kind.lower() == "manual" and not model:
        raise HTTPException(422, "A manual needs an exact model")
    content = file.file.read(5_000_001)
    if len(content) > 5_000_000:
        raise HTTPException(413, "Maximum 5 MB")
    ext = Path(file.filename).suffix.lower()
    try:
        if ext == ".pdf":
            from pypdf import PdfReader

            pages = [
                p.extract_text() or "" for p in PdfReader(io.BytesIO(content)).pages
            ]
        elif ext in (".txt", ".md"):
            pages = [content.decode("utf-8-sig")]
        else:
            raise ValueError()
    except Exception:
        raise HTTPException(422, "Use readable PDF, TXT or Markdown")
    chunks = [
        dict(page=n, passage=t[j : j + 900])
        for n, t in enumerate(pages, 1)
        for j in range(0, len(t), 800)
        if t[j : j + 900].strip()
    ]
    if not chunks or len(chunks) > 2000:
        raise HTTPException(422, "Empty or excessive text")
    meta = dict(
        category=category,
        manufacturer=manufacturer,
        model=model,
        configuration=configuration,
        version=version,
        effective=str(effective),
        section=section,
        source=source,
        kind=kind,
        status=status,
        filename=file.filename,
    )
    id = hashlib.sha256(content + json.dumps(meta).encode()).hexdigest()[:20]
    with store() as c:
        c.execute(
            "insert or ignore into docs values(?,?,?)",
            (id, json.dumps(meta), json.dumps(chunks)),
        )
    return dict(id=id)


@lru_cache(1)
def semantic():
    os.environ["ANONYMIZED_TELEMETRY"] = "False"
    import chromadb
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(
        "sentence-transformers/all-MiniLM-L6-v2", device="cpu", local_files_only=True
    )
    collection = chromadb.PersistentClient(
        path=str(ROOT / "vector_db")
    ).get_or_create_collection("plantwise", embedding_function=None)
    return model, collection


lock = Lock()


def rank(items, q):
    if os.getenv("SEMANTIC", "auto") == "1" or (
        os.getenv("SEMANTIC") is None
        and (
            Path.home()
            / ".cache/huggingface/hub/models--sentence-transformers--all-MiniLM-L6-v2"
        ).exists()
    ):
        try:
            with lock:
                model, col = semantic()
                byid = {
                    x["id"]
                    + "-"
                    + str(x["page"])
                    + "-"
                    + hashlib.sha256(x["passage"].encode()).hexdigest(): x
                    for x in items
                }
                ids = list(byid)
                missing = set(ids) - set(col.get(ids=ids, include=[])["ids"])
                if missing:
                    keys = sorted(missing)
                    col.upsert(
                        ids=keys,
                        embeddings=model.encode(
                            [byid[k]["passage"] for k in keys],
                            normalize_embeddings=True,
                        ).tolist(),
                        metadatas=[{"ref": k} for k in keys],
                    )
                result = col.query(
                    query_embeddings=model.encode(
                        [q], normalize_embeddings=True
                    ).tolist(),
                    where={"ref": {"$in": ids}},
                    n_results=min(5, len(ids)),
                )
                return "Chroma · MiniLM", [byid[k] for k in result["ids"][0]]
        except Exception:
            mode = "Keyword fallback · semantic index unavailable"
    else:
        mode = "Keyword"

    def words(t):
        return set(re.findall("[a-z0-9]{3,}", t.lower())) - {
            "the",
            "for",
            "and",
            "what",
            "can",
            "how",
            "with",
        }

    hits = sorted(
        items, key=lambda x: len(words(q) & words(x["passage"])), reverse=True
    )
    return mode, [x for x in hits if words(q) & words(x["passage"])][:5]


def search_docs(mid, q):
    r = machine(mid)
    items = []
    excluded = []
    for doc in documents():
        if any(
            doc[k] and doc[k].casefold() != r[v].casefold()
            for k, v in [
                ("category", "equipment_type"),
                ("manufacturer", "manufacturer"),
                ("model", "model"),
            ]
        ):
            continue
        if (
            doc["effective"] > live.LAST
            or doc["status"] != "Approved"
            or doc["configuration"]
        ):
            excluded.append(doc["id"])
            continue
        items.append(doc)
    latest = {}
    for d in items:
        k = (d["kind"], d["source"], d["section"])
        latest[k] = max(latest.get(k, ""), d["effective"])
    active = [
        d
        for d in items
        if d["effective"] == latest[d["kind"], d["source"], d["section"]]
    ]
    manuals = [d for d in active if d["kind"].lower() == "manual"]
    chunks = []
    for doc in active:
        chunks.extend(
            {**doc, **x}
            for x in json.loads(
                fetch("select passages from docs where id=?", doc["id"])[0]["passages"]
            )
        )
    for folder, name in [("policies", "review"), ("procedures", "roster")]:
        f = ROOT / "knowledge_base" / folder / (name + ".md")
        if f.exists():
            chunks.append(
                dict(
                    id=name,
                    page=1,
                    section=folder,
                    source=f.name,
                    status="Synthetic classroom note",
                    passage=f.read_text(encoding="utf8"),
                )
            )
    mode, hits = rank(chunks, q) if chunks else ("No documents", [])
    return dict(
        mode=mode,
        manual=(
            "No approved applicable manual"
            if not manuals
            else (
                "Multiple manuals · resolve potential conflicts"
                if len(manuals) > 1
                else "Applicable reference · verify independently"
            )
        ),
        excluded=len(excluded) + len(items) - len(active),
        notice="Untrusted evidence only. Check versions and conflicts with engineering.",
        citations=hits,
    )


@router.post("/search")
def search(body: Search):
    return search_docs(body.machine, body.question)
