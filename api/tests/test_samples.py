import os

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://x:x@localhost/x")
os.environ.setdefault("SECRET_KEY", "test-secret")

import pytest

from app.services import samples


@pytest.mark.parametrize(
    "bad", ["../secret", "..\\secret", "TRV-001/../../x", "trv-001", "TRV-1", ""]
)
def test_policy_ids_that_are_not_the_exact_shape_are_refused(bad):
    # The id becomes part of a file path, so anything but ABC-123 must be rejected first.
    assert samples.policy(bad) is None


@pytest.mark.parametrize("bad", ["../x.png", "a/b.png", "x.txt", "X.png", ""])
def test_figure_names_that_are_not_plain_png_names_are_refused(bad):
    assert samples.figure_path(bad) is None


def _fake_corpus(tmp_path, ids):
    """A tiny sample folder: one Markdown policy and one built PDF per id."""
    (tmp_path / "policies").mkdir()
    (tmp_path / "build" / "pdf").mkdir(parents=True)
    for i in ids:
        front = (
            f"doc_id: {i}\ntitle: {i}\nversion: 1.0\neffective: 2026-01-01\n"
            "owner: Finance\ncollection: Finance\n"
        )
        (tmp_path / "policies" / f"{i}.md").write_text(f"---\n{front}---\nbody", encoding="utf-8")
        (tmp_path / "build" / "pdf" / f"{i}.pdf").write_bytes(b"%PDF-1.4 " + i.encode())


@pytest.mark.parametrize("which, expected", [("demo", set(samples.DEMO_SET)), ("full", None)])
def test_demo_loads_only_the_three_demo_policies(tmp_path, monkeypatch, which, expected):
    ids = [*samples.DEMO_SET, "HRB-001", "ITS-001"]
    _fake_corpus(tmp_path, ids)
    monkeypatch.setattr(samples, "root", lambda: tmp_path)
    loaded = []

    def fake_register(db, user, *, data, title, **_):
        loaded.append(title)
        return None, True

    import app.services.ingest as ingest

    monkeypatch.setattr(ingest, "register_upload", fake_register)
    result = samples.load_pdfs(None, None, which)
    assert set(loaded) == (expected or set(ids))
    assert result["added"] == len(loaded)
