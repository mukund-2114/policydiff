"""The Document source: connect the customer's S3 bucket and import its PDFs (S18, D67).

Admin only, like Settings. The access key pair is tested against the bucket before it is saved,
stored encrypted, and never sent back: the page only learns whether keys are set. The audit log
records that a sync ran and its counts, never keys.
"""

from datetime import UTC, datetime
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import auth
from app.db.session import get_db
from app.models import Settings, User
from app.services import bucket_import, runtime, secrets

router = APIRouter(tags=["source"])


class SourceIn(BaseModel):
    bucket: str = Field(min_length=3, max_length=63)
    prefix: str = Field(default="", max_length=300)
    region: str = Field(default="", max_length=40)
    endpoint_url: str = Field(default="", max_length=300)  # empty = AWS; MinIO or R2 otherwise
    # Both or neither. Leave both out to keep the saved keys; send both empty to use the machine's
    # IAM role instead.
    access_key: str | None = Field(default=None, max_length=200)
    secret_key: str | None = Field(default=None, max_length=200)


class SourceOut(BaseModel):
    configured: bool
    bucket: str = ""
    prefix: str = ""
    region: str = ""
    endpoint_url: str = ""
    keys_set: bool = False
    status: dict | None = None  # the last sync: state, times, counts, error


def _row(db: Session, user: User) -> Settings:
    row = db.scalars(select(Settings).where(Settings.workspace_id == user.workspace_id)).first()
    if row is None:
        row = Settings(workspace_id=user.workspace_id, data={}, secrets={})
        db.add(row)
        db.flush()
    return row


def _out(row: Settings) -> SourceOut:
    saved = (row.data or {}).get("source")
    if not saved:
        return SourceOut(configured=False)
    return SourceOut(
        configured=True,
        bucket=saved["bucket"],
        prefix=saved.get("prefix", ""),
        region=saved.get("region", ""),
        endpoint_url=saved.get("endpoint_url", ""),
        keys_set="source_access_key" in (row.secrets or {}),
        status=(row.data or {}).get("source_status"),
    )


def is_running(status: dict | None) -> bool:
    """A sync counts as running unless it has been 'running' for over an hour (a dead worker)."""
    if not status or status.get("state") != "running":
        return False
    started = datetime.fromisoformat(status["started_at"])
    return (datetime.now(UTC) - started).total_seconds() < bucket_import.STALE_AFTER_SECONDS


@router.get("/source", response_model=SourceOut)
def get_source(user: User = Depends(auth.require_role("admin")), db: Session = Depends(get_db)):
    return _out(_row(db, user))


@router.put("/source", response_model=SourceOut)
def put_source(
    body: SourceIn,
    user: User = Depends(auth.require_role("admin")),
    db: Session = Depends(get_db),
):
    endpoint = body.endpoint_url.strip()
    if endpoint and urlparse(endpoint).scheme not in ("http", "https"):
        raise HTTPException(
            status_code=400, detail="The endpoint must start with http:// or https://"
        )
    if bool(body.access_key) != bool(body.secret_key):
        raise HTTPException(
            status_code=400, detail="Send the access key and the secret key together."
        )

    row = _row(db, user)
    stored = dict(row.secrets or {})
    if body.access_key is not None and body.secret_key is not None:
        if body.access_key:
            stored["source_access_key"] = secrets.encrypt(body.access_key.strip())
            stored["source_secret_key"] = secrets.encrypt(body.secret_key.strip())
        else:  # both empty: go back to the machine's own credentials
            stored.pop("source_access_key", None)
            stored.pop("source_secret_key", None)

    data = dict(row.data or {})
    data["source"] = {
        "bucket": body.bucket.strip(),
        "prefix": bucket_import.normalise_prefix(body.prefix),
        "region": body.region.strip(),
        "endpoint_url": endpoint,
    }
    candidate = Settings(workspace_id=row.workspace_id, data=data, secrets=stored)
    src = bucket_import.load_source(candidate)
    try:
        client = bucket_import.make_client(
            src, machine_credentials=runtime.is_owner(row.workspace_id)
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from None
    problem = bucket_import.check_source(client, src)
    if problem:  # tested before saving, so a typo never replaces a working setup
        raise HTTPException(status_code=400, detail=problem)

    if data.get("source_status") and (row.data or {}).get("source") != data["source"]:
        data.pop("source_status")  # a different bucket: the old result no longer applies
    row.data, row.secrets, row.updated_by = data, stored, user.id
    auth.audit(db, user, user.workspace_id, "source_change", bucket=data["source"]["bucket"])
    db.commit()
    return _out(row)


@router.delete("/source", response_model=SourceOut)
def delete_source(user: User = Depends(auth.require_role("admin")), db: Session = Depends(get_db)):
    """Disconnect the bucket. Documents already imported stay."""
    row = _row(db, user)
    data = {k: v for k, v in (row.data or {}).items() if k not in ("source", "source_status")}
    stored = {k: v for k, v in (row.secrets or {}).items() if not k.startswith("source_")}
    row.data, row.secrets, row.updated_by = data, stored, user.id
    auth.audit(db, user, user.workspace_id, "source_remove")
    db.commit()
    return _out(row)


@router.post("/source/sync", status_code=202)
def start_sync(user: User = Depends(auth.require_role("admin")), db: Session = Depends(get_db)):
    row = _row(db, user)
    if bucket_import.load_source(row) is None:
        raise HTTPException(status_code=409, detail="Connect a bucket first.")
    if is_running(_out(row).status):
        raise HTTPException(status_code=409, detail="A sync is already running.")
    from app.jobs import enqueue_bucket_sync  # here, so importing this module needs no job queue

    row.data = {
        **(row.data or {}),
        "source_status": {"state": "running", "started_at": bucket_import.now_iso()},
    }
    db.commit()
    try:
        enqueue_bucket_sync(user.id)
    except Exception:  # noqa: BLE001
        row.data = {
            **row.data,
            "source_status": {"state": "failed", "error": "Could not queue it."},
        }
        db.commit()
        raise HTTPException(status_code=503, detail="Could not queue the sync.") from None
    return {"queued": True}
