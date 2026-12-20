"""Import policy PDFs from the customer's own S3 bucket (S18, D67).

This is separate from app/storage.py. That module holds the app's own copies of files. This one
reads a bucket the customer already has, copies each new or changed PDF into the app, and sends it
through the same register_upload() path as a manual upload, so parsing, chunking and embedding are
unchanged. Each imported version remembers its source (s3://bucket/key) and the object's ETag.

The source settings live in the settings row: plain choices in `data["source"]`, the access key
pair encrypted in `secrets`. With no key pair, boto3 finds credentials itself (an IAM role on AWS).
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import PurePosixPath

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import DocumentVersion, Settings, User
from app.services import secrets
from app.services.ingest import UploadError, register_upload

log = logging.getLogger(__name__)

MAX_OBJECTS = 1000  # one sync never lists more than this, so a huge bucket cannot run for hours
STALE_AFTER_SECONDS = 3600  # a sync marked running for longer than this is treated as dead
DEFAULT_COLLECTION = "Imported"


@dataclass
class Source:
    bucket: str
    prefix: str = ""
    region: str = ""
    endpoint_url: str = ""  # empty means AWS; set it for MinIO or Cloudflare R2
    access_key: str = ""
    secret_key: str = ""


@dataclass
class RemoteFile:
    key: str
    etag: str
    size: int
    modified: datetime


def normalise_prefix(prefix: str) -> str:
    """'policies' becomes 'policies/'. A leading slash is dropped. Empty stays empty."""
    prefix = prefix.strip().lstrip("/")
    return prefix if not prefix or prefix.endswith("/") else prefix + "/"


def load_source(row: Settings | None) -> Source | None:
    """The saved source, with its keys decrypted. None if no bucket has been set."""
    saved = ((row.data or {}).get("source") if row else None) or None
    if not saved or not saved.get("bucket"):
        return None
    stored = row.secrets or {}

    def key(name: str) -> str:
        token = stored.get(name)
        return (secrets.decrypt(token) if token else "") or ""

    return Source(
        bucket=saved["bucket"],
        prefix=saved.get("prefix", ""),
        region=saved.get("region", ""),
        endpoint_url=saved.get("endpoint_url", ""),
        access_key=key("source_access_key"),
        secret_key=key("source_secret_key"),
    )


def make_client(src: Source, *, machine_credentials: bool):
    """A bucket client. Without keys, boto3 uses the server's own AWS credentials (its IAM role).

    Only the server owner's workspace may do that (`machine_credentials`). Anyone else who signs up
    must give keys, or they could read buckets that only the server is allowed to read.
    """
    import boto3  # here, so the app starts without a bucket being configured

    if not (src.access_key and src.secret_key) and not machine_credentials:
        raise ValueError("Enter an access key and a secret key for this bucket.")

    return boto3.client(
        "s3",
        endpoint_url=src.endpoint_url or None,
        region_name=src.region or None,
        aws_access_key_id=src.access_key or None,
        aws_secret_access_key=src.secret_key or None,
    )


def check_source(client, src: Source) -> str | None:
    """None when the bucket can be listed, else a message the admin can act on."""
    from botocore.exceptions import BotoCoreError, ClientError

    try:
        client.list_objects_v2(Bucket=src.bucket, Prefix=src.prefix, MaxKeys=1)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("NoSuchBucket", "404"):
            return "That bucket does not exist."
        if code in ("AccessDenied", "403", "InvalidAccessKeyId", "SignatureDoesNotMatch"):
            return (
                "The bucket refused these credentials. "
                "The key needs s3:ListBucket and s3:GetObject."
            )
        return f"The bucket returned an error: {code or exc}"
    except BotoCoreError as exc:
        return f"Could not reach the bucket: {str(exc)[:200]}"
    return None


def list_pdfs(client, src: Source, max_bytes: int) -> tuple[list[RemoteFile], dict]:
    """Every PDF under the prefix, plus counts of what was left out and why."""
    found: list[RemoteFile] = []
    skipped = {"too_large": 0, "over_limit": 0}
    token = None
    while True:
        args = {"Bucket": src.bucket, "Prefix": src.prefix}
        if token:
            args["ContinuationToken"] = token
        page = client.list_objects_v2(**args)
        for obj in page.get("Contents", []):
            if not obj["Key"].lower().endswith(".pdf"):
                continue
            if obj["Size"] > max_bytes:
                skipped["too_large"] += 1
                continue
            if len(found) >= MAX_OBJECTS:
                skipped["over_limit"] += 1
                continue
            found.append(
                RemoteFile(
                    obj["Key"], obj.get("ETag", "").strip('"'), obj["Size"], obj["LastModified"]
                )
            )
        if not page.get("IsTruncated"):
            break
        token = page.get("NextContinuationToken")
    return found, skipped


def names_for(f: RemoteFile, prefix: str) -> tuple[str, str, str]:
    """(title, collection, version label) for an object.

    The file name without .pdf is the title. The first folder under the prefix is the collection,
    so s3://bucket/policies/HR/leave.pdf becomes leave in HR. The label is the object's last
    modified time, so a replaced file arrives as a new version of the same document.
    """
    rel = PurePosixPath(f.key[len(prefix) :] if f.key.startswith(prefix) else f.key)
    folders = rel.parts[:-1]
    title = rel.stem[:300] or "Untitled"
    collection = folders[0][:200] if folders else DEFAULT_COLLECTION
    label = f.modified.astimezone(UTC).strftime("%Y-%m-%d %H:%M")
    return title, collection, label


def _known(db: Session, workspace_id: uuid.UUID, uri: str, etag: str) -> bool:
    return (
        db.scalar(
            select(DocumentVersion.id).where(
                DocumentVersion.workspace_id == workspace_id,
                DocumentVersion.source_uri == uri,
                DocumentVersion.source_etag == etag,
            )
        )
        is not None
    )


def sync(db: Session, user: User, client, src: Source) -> dict:
    """Import every new or changed PDF. Returns counts for the status line and the audit log.

    A file whose URI and ETag are already recorded is skipped without being downloaded. One bad
    file is counted and logged, and the rest still import.
    """
    max_bytes = get_settings().max_upload_mb * 1024 * 1024
    files, skipped = list_pdfs(client, src, max_bytes)
    counts = {
        "listed": len(files),
        "imported": 0,
        "unchanged": 0,
        "duplicate": 0,
        "failed": 0,
        "too_large": skipped["too_large"],
        "over_limit": skipped["over_limit"],
        "errors": [],
    }
    for f in files:
        uri = f"s3://{src.bucket}/{f.key}"
        if _known(db, user.workspace_id, uri, f.etag):
            counts["unchanged"] += 1
            continue
        try:
            data = client.get_object(Bucket=src.bucket, Key=f.key)["Body"].read(max_bytes + 1)
            title, collection, label = names_for(f, src.prefix)
            version, created = register_upload(
                db,
                user,
                data=data,
                title=title,
                collection=collection,
                version_label=label,
                source_uri=uri,
                source_etag=f.etag,
            )
        except Exception as exc:  # noqa: BLE001 - a bad file must not stop the others
            db.rollback()
            counts["failed"] += 1
            if len(counts["errors"]) < 10:
                msg = str(exc) if isinstance(exc, UploadError) else type(exc).__name__
                counts["errors"].append(f"{f.key}: {msg[:200]}")
            log.warning("bucket import failed for %s: %s", uri, exc)
            continue
        if created:
            counts["imported"] += 1
        else:
            # The same bytes were uploaded by hand before. Remember the source so the next sync
            # can skip this file without downloading it.
            counts["duplicate"] += 1
            if version.source_uri is None:
                version.source_uri, version.source_etag = uri, f.etag
                db.commit()
    return counts


def now_iso() -> str:
    return datetime.now(UTC).isoformat()
