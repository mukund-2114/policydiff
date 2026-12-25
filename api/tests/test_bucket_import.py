import os

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://x:x@localhost/x")
os.environ.setdefault("SECRET_KEY", "test-secret")

import io
from datetime import UTC, datetime
from types import SimpleNamespace

from app.services import bucket_import as bi
from app.services import secrets


def _file(key, size=100, etag="e1"):
    return bi.RemoteFile(key, etag, size, datetime(2026, 11, 27, 9, 30, tzinfo=UTC))


def test_prefix_is_given_a_trailing_slash_and_no_leading_one():
    assert bi.normalise_prefix("policies") == "policies/"
    assert bi.normalise_prefix("/policies/hr/") == "policies/hr/"
    assert bi.normalise_prefix("  ") == ""


def test_names_come_from_the_path():
    title, coll, label = bi.names_for(_file("policies/HR/leave-policy.pdf"), "policies/")
    assert (title, coll, label) == ("leave-policy", "HR", "2026-11-27 09:30")


def test_a_file_directly_under_the_prefix_goes_to_the_default_collection():
    _, coll, _ = bi.names_for(_file("policies/travel.pdf"), "policies/")
    assert coll == bi.DEFAULT_COLLECTION


class FakeBucket:
    def __init__(self, objects, page_size=1000):
        self.objects = objects  # key -> (bytes, size override or None)
        self.page_size = page_size

    def list_objects_v2(self, Bucket, Prefix="", MaxKeys=1000, ContinuationToken=None):  # noqa: N803
        keys = sorted(k for k in self.objects if k.startswith(Prefix))
        start = int(ContinuationToken or 0)
        chunk = keys[start : start + self.page_size]
        more = start + self.page_size < len(keys)
        page = {
            "Contents": [
                {
                    "Key": k,
                    "Size": self.objects[k][1] or len(self.objects[k][0]),
                    "ETag": '"abc"',
                    "LastModified": datetime(2026, 11, 27, tzinfo=UTC),
                }
                for k in chunk
            ],
            "IsTruncated": more,
        }
        if more:
            page["NextContinuationToken"] = str(start + self.page_size)
        return page

    def get_object(self, Bucket, Key):  # noqa: N803
        return {"Body": io.BytesIO(self.objects[Key][0])}


SRC = bi.Source(bucket="mybucket", prefix="policies/")


def test_only_pdfs_under_the_prefix_are_listed_and_large_ones_are_counted():
    client = FakeBucket(
        {
            "policies/a.pdf": (b"%PDF", None),
            "policies/B.PDF": (b"%PDF", None),
            "policies/notes.txt": (b"x", None),
            "other/c.pdf": (b"%PDF", None),
            "policies/huge.pdf": (b"%PDF", 999),
        }
    )
    files, skipped = bi.list_pdfs(client, SRC, max_bytes=100)
    assert [f.key for f in files] == ["policies/B.PDF", "policies/a.pdf"]
    assert skipped == {"too_large": 1, "over_limit": 0}
    assert files[0].etag == "abc"  # the quotes S3 puts around an ETag are removed


def test_listing_follows_pages_and_stops_at_the_cap(monkeypatch):
    monkeypatch.setattr(bi, "MAX_OBJECTS", 3)
    client = FakeBucket({f"policies/{i}.pdf": (b"%PDF", None) for i in range(5)}, page_size=2)
    files, skipped = bi.list_pdfs(client, SRC, max_bytes=100)
    assert len(files) == 3
    assert skipped["over_limit"] == 2


class FakeDb:
    """Just enough of a session for sync(): a set of (uri, etag) already imported."""

    def __init__(self, known=()):
        self.known = set(known)
        self.rolled_back = 0
        self.commits = 0

    def scalar(self, query):
        uri, etag = _compiled_params(query)
        return 1 if (uri, etag) in self.known else None

    def rollback(self):
        self.rolled_back += 1

    def commit(self):
        self.commits += 1


def _compiled_params(query):
    # Read the values by column name: the query also filters on the workspace id.
    params = query.compile().params
    uri = next(v for k, v in params.items() if k.startswith("source_uri"))
    etag = next(v for k, v in params.items() if k.startswith("source_etag"))
    return uri, etag


def _user():
    return SimpleNamespace(workspace_id="ws")


def test_sync_skips_known_files_imports_new_ones_and_survives_a_bad_one(monkeypatch):
    calls = []

    def fake_register(db, user, **kw):
        if kw["title"] == "bad":
            raise bi.UploadError("The file is not a PDF.")
        calls.append(kw)
        return SimpleNamespace(source_uri=kw["source_uri"]), True

    monkeypatch.setattr(bi, "register_upload", fake_register)
    client = FakeBucket(
        {
            "policies/known.pdf": (b"%PDF", None),
            "policies/new.pdf": (b"%PDF", None),
            "policies/bad.pdf": (b"nope", None),
        }
    )
    db = FakeDb(known=[("s3://mybucket/policies/known.pdf", "abc")])
    counts = bi.sync(db, _user(), client, SRC)
    assert counts["listed"] == 3
    assert counts["unchanged"] == 1
    assert counts["imported"] == 1
    assert counts["failed"] == 1
    assert counts["errors"] == ["policies/bad.pdf: The file is not a PDF."]
    assert calls[0]["source_uri"] == "s3://mybucket/policies/new.pdf"
    assert calls[0]["source_etag"] == "abc"
    assert db.rolled_back == 1


def test_a_duplicate_of_a_manual_upload_gets_its_source_recorded(monkeypatch):
    existing = SimpleNamespace(source_uri=None, source_etag=None)
    monkeypatch.setattr(bi, "register_upload", lambda db, user, **kw: (existing, False))
    db = FakeDb()
    counts = bi.sync(db, _user(), FakeBucket({"policies/a.pdf": (b"%PDF", None)}), SRC)
    assert counts["duplicate"] == 1
    assert existing.source_uri == "s3://mybucket/policies/a.pdf"
    assert existing.source_etag == "abc"


def test_the_saved_source_decrypts_its_keys_and_has_none_without_a_bucket():
    assert bi.load_source(None) is None
    row = SimpleNamespace(
        data={"source": {"bucket": "b", "prefix": "p/", "endpoint_url": "http://minio:9000"}},
        secrets={
            "source_access_key": secrets.encrypt("AK"),
            "source_secret_key": secrets.encrypt("SK"),
        },
    )
    src = bi.load_source(row)
    assert (src.bucket, src.prefix, src.access_key, src.secret_key) == ("b", "p/", "AK", "SK")
    assert src.endpoint_url == "http://minio:9000"
    assert bi.load_source(SimpleNamespace(data={}, secrets={})) is None
