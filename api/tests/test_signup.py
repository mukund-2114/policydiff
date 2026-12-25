"""Open signup (D68): who may sign up, and what a new workspace may and may not use."""

import os

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://x:x@localhost/x")
os.environ.setdefault("SECRET_KEY", "test-secret")

import uuid
from types import SimpleNamespace

import pytest
from fastapi import HTTPException, Response

from app.auth import COOKIE_NAME
from app.config import get_settings
from app.models import User, Workspace
from app.routers.auth import SignupIn, check_signup, display_name, signup
from app.services import bucket_import, runtime, secrets

OWNER, STRANGER = uuid.uuid4(), uuid.uuid4()


class FakeDb:
    """Enough of a session for signup: `scalar` answers the signup count, then the email lookup."""

    def __init__(self, recent=0, existing=None):
        self.answers = [recent, existing]
        self.added, self.committed = [], False

    def scalar(self, _query):
        return self.answers.pop(0)

    def add(self, obj):
        self.added.append(obj)

    def flush(self):
        pass

    def commit(self):
        self.committed = True


@pytest.fixture
def signup_on(monkeypatch):
    monkeypatch.setattr(get_settings(), "allow_signup", True)


def body(**kw):
    return SignupIn(
        **{"email": "Ana@Example.com", "password": "a long password", "name": "Ana Lopez", **kw}
    )


# The rules for the details


def test_good_details_pass():
    assert check_signup("ana@example.com", "ten chars!") is None


@pytest.mark.parametrize("email", ["", "ana", "ana@", "@example.com", "ana@example", "a b@x.com"])
def test_a_malformed_email_is_refused(email):
    assert "email" in check_signup(email, "a long password")


def test_a_short_password_is_refused():
    assert "at least 10" in check_signup("ana@example.com", "short")


def test_a_huge_password_is_refused():
    assert "at most" in check_signup("ana@example.com", "x" * 201)


# The endpoint


def test_signup_is_refused_when_switched_off(monkeypatch):
    monkeypatch.setattr(get_settings(), "allow_signup", False)
    with pytest.raises(HTTPException) as e:
        signup(body(), Response(), FakeDb())
    assert e.value.status_code == 403


def test_signup_makes_a_new_workspace_with_the_person_as_admin(signup_on):
    db, response = FakeDb(), Response()
    out = signup(body(organization="Northwind Air"), response, db)
    workspaces = [o for o in db.added if isinstance(o, Workspace)]
    users = [o for o in db.added if isinstance(o, User)]
    assert [w.name for w in workspaces] == ["Northwind Air"]
    assert out.email == "ana@example.com" and out.role == "admin"
    assert users[0].password_hash != "a long password"  # stored hashed
    assert db.committed and COOKIE_NAME in response.headers["set-cookie"]


def test_without_an_organization_the_workspace_is_named_after_the_person(signup_on):
    db = FakeDb()
    out = signup(body(email="ana@gmail.com"), Response(), db)
    assert [o.name for o in db.added if isinstance(o, Workspace)] == ["Ana's workspace"]
    assert out.name == "Ana Lopez"


def test_a_name_is_required(signup_on):
    with pytest.raises(HTTPException) as e:
        signup(body(name="  "), Response(), FakeDb())
    assert e.value.status_code == 400


def test_a_missing_name_is_made_from_the_email():
    assert display_name(User(email="ana.lopez@gmail.com", name=None)) == "Ana Lopez"
    assert display_name(User(email="x@y.com", name="Mukund")) == "Mukund"


def test_an_email_that_already_has_an_account_is_refused(signup_on):
    with pytest.raises(HTTPException) as e:
        signup(body(), Response(), FakeDb(existing=uuid.uuid4()))
    assert e.value.status_code == 409


def test_too_many_signups_in_an_hour_are_refused(signup_on):
    with pytest.raises(HTTPException) as e:
        signup(body(), Response(), FakeDb(recent=get_settings().signups_per_hour))
    assert e.value.status_code == 429


# Whose keys a workspace may use


@pytest.fixture
def owner_is(monkeypatch):
    monkeypatch.setattr(runtime, "owner_workspace", lambda: OWNER)
    monkeypatch.setattr(get_settings(), "openai_api_key", "sk-owner")


def test_the_owner_workspace_uses_the_env_key(owner_is, monkeypatch):
    monkeypatch.setattr(runtime, "_row", lambda ws: None)
    assert runtime.secret("openai", OWNER) == "sk-owner"
    assert runtime.key_source("openai", OWNER) == "env"


def test_a_new_workspace_never_gets_the_env_key(owner_is, monkeypatch):
    monkeypatch.setattr(runtime, "_row", lambda ws: None)
    assert runtime.secret("openai", STRANGER) == ""
    assert runtime.key_source("openai", STRANGER) is None


def test_a_new_workspace_uses_the_key_it_saved(owner_is, monkeypatch):
    row = SimpleNamespace(data={}, secrets={"openai": secrets.encrypt("sk-theirs")})
    monkeypatch.setattr(runtime, "_row", lambda ws: row if ws == STRANGER else None)
    assert runtime.secret("openai", STRANGER) == "sk-theirs"


def test_no_workspace_means_no_saved_choices():
    assert runtime.stored_data(None) == {}


# Bucket import with the server's own credentials


def test_a_bucket_without_keys_is_refused_for_anyone_but_the_owner():
    src = bucket_import.Source(
        bucket="b", prefix="", region="", endpoint_url="", access_key="", secret_key=""
    )
    with pytest.raises(ValueError, match="access key"):
        bucket_import.make_client(src, machine_credentials=False)
