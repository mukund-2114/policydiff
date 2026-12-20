"""Jobs the worker runs. One job per pipeline stage, so a failed stage can be retried alone."""

import json
import logging
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from datetime import UTC, date, datetime
from pathlib import Path

import pymupdf
from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from app.auth import audit
from app.config import get_settings
from app.db.session import get_engine
from app.jobs import enqueue_chunk, enqueue_embed, enqueue_enrich, queue
from app.models import (
    Chunk,
    Document,
    DocumentVersion,
    Finding,
    PairJudgment,
    Scan,
    Settings,
    User,
)
from app.pipeline import enrich
from app.pipeline.chunk import FIGURE_PLACEHOLDER, chunk_pages, context_header
from app.pipeline.embed import MAX_CHARS, embedding_input
from app.pipeline.judge import PROMPT_VERSION
from app.pipeline.parse import parse_pdf
from app.pipeline.stages import run_stage
from app.providers.base import ProviderError
from app.providers.registry import (
    effective_config,
    get_chat,
    get_embedder,
    get_reranker,
    get_vision,
)
from app.services import bucket_import, runtime
from app.services.params import get_params
from app.services.scan import finish, run_scan
from app.services.versions import plan_supersede
from app.storage import get_storage, parsed_key

log = logging.getLogger(__name__)

FACT_THREADS = 12  # key-fact calls in flight at once; each one is short and waits on the network


@queue.task(name="parse_version")
def parse_version(version_id: str) -> None:
    with Session(get_engine()) as db:
        version = db.get(DocumentVersion, uuid.UUID(version_id))
        if version is None:
            return
        with run_stage(db, version, "parsing", "parsing") as stage:
            storage = get_storage()
            # The parser needs a real file, so copy the PDF to a temp folder that is removed after.
            with tempfile.TemporaryDirectory() as tmp:
                pdf = Path(tmp) / "doc.pdf"
                storage.download(version.file_path, pdf)
                raw, summary = parse_pdf(pdf)
            key = parsed_key(version.id)
            storage.put(key, json.dumps(raw).encode("utf-8"))
            version.parsed_json_path = key
            stage.detail = summary
        if version.status != "failed":
            version.status = "parsed"
            db.commit()
            enqueue_chunk(version.id)


@queue.task(name="chunk_version")
def chunk_version(version_id: str) -> None:
    """Cut the saved parser output into clauses, then add the context line to each one.

    Running it again replaces the old chunks, so it is also how a version is re-chunked.
    """
    settings = get_settings()
    with Session(get_engine()) as db:
        version = db.get(DocumentVersion, uuid.UUID(version_id))
        if version is None or not version.parsed_json_path:
            return
        ws = version.workspace_id  # whose settings and keys this job uses
        params = get_params(ws)
        with run_stage(db, version, "chunking", "chunking") as stage:
            raw = json.loads(get_storage().get(version.parsed_json_path))
            embed = get_embedder(ws).embed if params.chunk_strategy == "semantic" else None
            drafts, stats = chunk_pages(
                raw,
                params.chunk_max_tokens,
                params.chunk_overlap_tokens,
                figures=settings.summarize_media,
                strategy=params.chunk_strategy,
                embed=embed,
            )
            # Judgments and findings point at the old chunks, so they go with them. A new scan
            # judges the new chunks.
            old_ids = select(Chunk.id).where(Chunk.version_id == version.id)
            stale = select(PairJudgment.id).where(
                PairJudgment.chunk_a.in_(old_ids) | PairJudgment.chunk_b.in_(old_ids)
            )
            db.execute(delete(Finding).where(Finding.judgment_id.in_(stale)))
            db.execute(delete(PairJudgment).where(PairJudgment.id.in_(stale)))
            db.execute(delete(Chunk).where(Chunk.version_id == version.id))
            for i, d in enumerate(drafts):
                db.add(
                    Chunk(
                        workspace_id=version.workspace_id,
                        version_id=version.id,
                        kind=d.kind,
                        position=i,
                        heading_path=d.heading_path,
                        text=d.text,
                        page=d.page,
                        bbox={"boxes": d.boxes},
                    )
                )
            stage.detail = stats
        if version.status == "failed":
            return
        with run_stage(db, version, "headers", "chunking") as stage:
            doc = db.get(Document, version.document_id)
            chunks = db.scalars(select(Chunk).where(Chunk.version_id == version.id)).all()
            for c in chunks:
                c.context_header = context_header(
                    doc.title, version.version_label, version.effective_from, c.heading_path
                )
            stage.detail = {
                "chunks": len(chunks),
                "example": chunks[0].context_header if chunks else "",
            }
        if version.status != "failed":
            version.status = "chunked"
            db.commit()
            enqueue_enrich(version.id)


@queue.task(name="enrich_version")
def enrich_version(version_id: str) -> None:
    """Describe tables and figures and pull facts out of chunks, then hand over to embedding.

    Safe to run again: it fills only what is still empty. A chunk the model fails on is left empty
    and logged in the stage detail, so one bad answer does not stop the document.
    """
    settings = get_settings()
    with Session(get_engine()) as db:
        version = db.get(DocumentVersion, uuid.UUID(version_id))
        if version is None:
            return
        with run_stage(db, version, "enriching", "chunking") as stage:
            chunks = db.scalars(
                select(Chunk).where(Chunk.version_id == version.id).order_by(Chunk.position)
            ).all()
            detail = {"summaries": 0, "figures": 0, "facts": 0, "failed": 0, "tokens": 0}
            if (settings.summarize_media or settings.extract_facts) and chunks:
                ws = version.workspace_id
                chat, vision = get_chat(ws), get_vision(ws)
                with tempfile.TemporaryDirectory() as tmp:
                    pdf = Path(tmp) / "doc.pdf"
                    get_storage().download(version.file_path, pdf)
                    with pymupdf.open(pdf) as doc:
                        for c in chunks:
                            _describe_media(c, chat, vision, doc, settings, detail)
                        db.commit()
                if settings.extract_facts:
                    _add_facts(chunks, chat, detail)
                    db.commit()
            stage.detail = detail
        if version.status != "failed":
            version.status = "chunked"
            db.commit()
            enqueue_embed(version.id)


def _describe_media(c: Chunk, chat, vision, pdf, settings, detail: dict) -> None:
    """A summary for a table, or a reading of a figure. A few per document, so one at a time."""
    if not settings.summarize_media:
        return
    try:
        if c.kind == "table" and not c.summary:
            c.summary, tokens = enrich.summarize_table(chat, c.heading_path, c.text)
            detail["summaries"] += 1
        elif c.kind == "figure" and c.text == FIGURE_PLACEHOLDER:
            box = c.bbox["boxes"][0]
            page = pdf[box["page"] - 1]
            png = page.get_pixmap(clip=pymupdf.Rect(*box["bbox"]), dpi=200).tobytes("png")
            reading, tokens = enrich.read_figure(vision, c.heading_path, png)
            c.text = enrich.figure_text(reading)
            detail["figures"] += 1
        else:
            return
        detail["tokens"] += tokens
    except ProviderError as e:
        detail["failed"] += 1
        log.warning("enrich failed for chunk %s: %s", c.id, e)


def _add_facts(chunks: list[Chunk], chat, detail: dict) -> None:
    """Key facts for every chunk that has none. One call each, so they run side by side.

    The calls wait on the network. Reading and writing the chunks stays on this thread, because a
    database session is not thread safe. A figure gets no facts: its text already lists its values.
    """
    todo = [c for c in chunks if c.facts is None and c.kind != "figure"]
    with ThreadPoolExecutor(max_workers=FACT_THREADS) as pool:
        futures = [pool.submit(enrich.extract_facts, chat, c.heading_path, c.text) for c in todo]
        for c, future in zip(todo, futures, strict=True):
            try:
                items, tokens = future.result()
            except ProviderError as e:
                detail["failed"] += 1
                log.warning("facts failed for chunk %s: %s", c.id, e)
                continue
            c.facts = {"items": items}
            detail["facts"] += 1
            detail["tokens"] += tokens


@queue.task(name="embed_version")
def embed_version(version_id: str) -> None:
    """Turn each chunk into a vector and a keyword index. Safe to run again."""
    with Session(get_engine()) as db:
        version = db.get(DocumentVersion, uuid.UUID(version_id))
        if version is None:
            return
        prior = version.status  # a retired version stays retired when it is embedded again
        with run_stage(db, version, "embedding", "embedding") as stage:
            chunks = db.scalars(
                select(Chunk).where(Chunk.version_id == version.id).order_by(Chunk.position)
            ).all()
            inputs = [embedding_input(c.context_header, c.text, c.summary) for c in chunks]
            embedder = get_embedder(version.workspace_id)
            for chunk, vector in zip(chunks, embedder.embed(inputs), strict=True):
                chunk.embedding = vector
                chunk.embedding_model = embedder.model
            # The keyword index is built by Postgres from the same text the embedding saw.
            db.execute(
                update(Chunk)
                .where(Chunk.version_id == version.id)
                .values(
                    tsv=func.to_tsvector(
                        "english", func.concat_ws(" ", Chunk.context_header, Chunk.text)
                    )
                )
            )
            stage.detail = {
                "chunks": len(chunks),
                "model": embedder.model,
                "dimensions": embedder.dims,
                "cut_to_fit": sum(len(x) >= MAX_CHARS for x in inputs),
            }
        if version.status == "failed":
            return
        if prior == "superseded":
            version.status = "superseded"
            db.commit()
            return
        version.status = "ready"
        others = db.scalars(
            select(DocumentVersion).where(
                DocumentVersion.document_id == version.document_id,
                DocumentVersion.id != version.id,
            )
        ).all()
        for old, end in plan_supersede(version, list(others), date.today()):
            old.status, old.effective_to = "superseded", end
        db.commit()


def _set_sync_status(db: Session, row: Settings, status: dict) -> None:
    row.data = {**(row.data or {}), "source_status": status}  # a new dict, so JSONB sees the change
    db.commit()


@queue.task(name="sync_bucket")
def sync_bucket(user_id: str) -> None:
    """Import new and changed PDFs from the customer's bucket. The status is kept in settings."""
    with Session(get_engine()) as db:
        user = db.get(User, uuid.UUID(user_id))
        row = db.scalars(select(Settings).where(Settings.workspace_id == user.workspace_id)).first()
        src = bucket_import.load_source(row)
        if src is None:
            return
        started = bucket_import.now_iso()
        _set_sync_status(db, row, {"state": "running", "started_at": started})
        try:
            client = bucket_import.make_client(
                src, machine_credentials=runtime.is_owner(user.workspace_id)
            )
            counts = bucket_import.sync(db, user, client, src)
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            log.exception("bucket sync failed")
            row = db.scalars(select(Settings).where(Settings.id == row.id)).first()
            status = {"state": "failed", "started_at": started, "error": str(exc)[:300]}
            audit(db, user, user.workspace_id, "bucket_sync", state="failed")
        else:
            status = {
                "state": "done",
                "started_at": started,
                "finished_at": bucket_import.now_iso(),
            }
            status["counts"] = counts
            audit(
                db,
                user,
                user.workspace_id,
                "bucket_sync",
                state="done",
                **{k: v for k, v in counts.items() if k != "errors"},
            )
        row = db.scalars(select(Settings).where(Settings.id == row.id)).first()
        _set_sync_status(db, row, status)


@queue.task(name="scan_version")
def scan_version(scan_id: str) -> None:
    """Look for conflicts between every clause of one version and the rest of the library."""
    with Session(get_engine()) as db:
        scan = db.get(Scan, uuid.UUID(scan_id))
        if scan is None or scan.status != "queued":
            return
        version = db.get(DocumentVersion, uuid.UUID(scan.scope.removeprefix("version:")))
        scan.status, scan.started_at = "running", datetime.now(UTC)
        db.commit()
        ws = scan.workspace_id
        cfg = effective_config(ws)
        params = get_params(ws)
        snapshot = {  # what this scan ran with, so a finding can be traced to it
            "chat": f"{cfg.chat.provider}/{cfg.chat.model}",
            "rerank": f"{cfg.rerank.provider}/{cfg.rerank.model or 'default'}",
            **asdict(params),  # every search and ranking number this scan ran with
            "prompt_version": PROMPT_VERSION,
        }
        try:
            stats = run_scan(
                db,
                scan,
                version,
                get_chat(ws),
                get_reranker(ws),
                params,
                get_embedder(ws),
                get_chat(ws, fast=True),
            )
        except Exception as exc:  # noqa: BLE001
            db.rollback()
            log.exception("scan %s failed", scan_id)
            finish(scan, "failed", {**snapshot, "error": f"{type(exc).__name__}: {exc}"[:500]})
        else:
            # A scan where the judge never answered is a failure, not an empty result.
            ok = stats.failed == 0 or stats.judged > 0
            finish(scan, "done" if ok else "failed", {**snapshot, "stats": asdict(stats)})
        audit(
            db,
            None,
            scan.workspace_id,
            "scan_finish",
            scan_id=str(scan.id),
            status=scan.status,
            model=snapshot["chat"],
            judge_calls=scan.judge_calls,
            tokens=scan.tokens,
        )
        db.commit()
