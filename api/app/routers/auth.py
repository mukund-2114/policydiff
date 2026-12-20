"""Sign in, sign out, and open signup (D68).

Signup creates a new, empty workspace and makes the new person its admin. Nothing in one workspace
is visible from another. The new workspace has no model keys: its admin adds their own on the
Settings page, because the keys in .env belong to the server owner (see services/runtime.py).
"""

import re
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import auth
from app.config import get_settings
from app.db.session import get_db
from app.models import AuditEvent, User, Workspace
from app.services import runtime

router = APIRouter(prefix="/auth", tags=["auth"])

# Hash checked when the email is unknown, so response time does not reveal which emails exist.
_DUMMY_HASH = auth.hash_password("not-a-real-password")


class LoginIn(BaseModel):
    email: str
    password: str


class SignupIn(BaseModel):
    email: str
    password: str
    name: str = ""  # the person's name, shown in the sidebar
    organization: str = ""  # the workspace name; optional


class UserOut(BaseModel):
    id: str
    email: str
    name: str  # the person's name, or one made from the email when none was given
    role: str
    workspace: str = ""  # the workspace name, shown in the sidebar


class ProfileIn(BaseModel):
    name: str


class PasswordIn(BaseModel):
    current_password: str
    new_password: str


class WorkspaceIn(BaseModel):
    name: str


MAX_NAME = 100


def display_name(user: User) -> str:
    """The saved name, else the email before the @, tidied: "ana.lopez" becomes "Ana Lopez"."""
    if user.name:
        return user.name
    local = re.split(r"[._-]+", user.email.split("@")[0])
    return " ".join(w.capitalize() for w in local if w) or user.email


def default_workspace_name(name: str, organization: str) -> str:
    """The organization if given, else "<first name>'s workspace". Never the email domain."""
    if organization.strip():
        return organization.strip()[:200]
    first = name.strip().split()[0] if name.strip() else "My"
    return f"{first}'s workspace" if first != "My" else "My workspace"


def _user_out(db: Session, user: User) -> UserOut:
    ws = db.get(Workspace, user.workspace_id)
    return UserOut(
        id=str(user.id),
        email=user.email,
        name=display_name(user),
        role=user.role,
        workspace=ws.name if ws else "",
    )


# A light check only: one @, something on each side, a dot in the domain. The real test of an
# address is whether mail arrives, and this app sends none yet.
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD = 10  # length matters more than symbol rules (NIST SP 800-63B)
MAX_PASSWORD = 200


MAX_FAILED_LOGINS = 5
LOCKOUT = timedelta(minutes=15)


def _locked_out(db: Session, email: str) -> bool:
    """Five failed sign-ins for one address in 15 minutes block further tries for that address.

    The count comes from the audit log, so it needs no extra table and survives a restart. A
    correct password does not clear it, which keeps a guesser from learning when they hit the right
    one.
    """
    since = datetime.now(UTC) - LOCKOUT
    failures = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.action == "login_failed",
            AuditEvent.created_at >= since,
            AuditEvent.detail["email"].astext == email[:100],
        )
    )
    return (failures or 0) >= MAX_FAILED_LOGINS


@router.post("/login", response_model=UserOut)
def login(body: LoginIn, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    ok = auth.verify_password(user.password_hash if user else _DUMMY_HASH, body.password)
    email = body.email.strip().lower()
    if _locked_out(db, email):
        raise HTTPException(
            status_code=429, detail="Too many failed sign-ins. Try again in 15 minutes."
        )
    if not user or not ok:
        # A miss on an unknown address is logged in the server owner's workspace, never in a
        # stranger's, so one team cannot see which addresses were tried against another.
        ws = user.workspace_id if user else runtime.owner_workspace()
        if ws:
            auth.audit(db, None, ws, "login_failed", email=email[:100])
            db.commit()
        raise HTTPException(status_code=401, detail="Email or password is incorrect")
    _start_session(response, user)
    auth.audit(db, user, user.workspace_id, "login")
    db.commit()
    return _user_out(db, user)


def _start_session(response: Response, user: User) -> None:
    s = get_settings()
    response.set_cookie(
        auth.COOKIE_NAME,
        auth.make_session_token(user.id),
        max_age=s.session_max_age_seconds,
        httponly=True,
        samesite="lax",
        secure=s.cookie_secure,
    )


@router.get("/options")
def options():
    """What the sign-in page may offer. Public, so the page can show or hide Create account."""
    return {"signup": get_settings().allow_signup}


def check_signup(email: str, password: str) -> str | None:
    """A message for the person, or None when the details are acceptable. Pure, so it is tested."""
    if len(email) > 320 or not EMAIL.match(email):
        return "Enter a valid email address."
    if len(password) < MIN_PASSWORD:
        return f"Use at least {MIN_PASSWORD} characters for the password."
    if len(password) > MAX_PASSWORD:
        return f"Use at most {MAX_PASSWORD} characters for the password."
    return None


@router.post("/signup", response_model=UserOut, status_code=201)
def signup(body: SignupIn, response: Response, db: Session = Depends(get_db)):
    s = get_settings()
    if not s.allow_signup:
        raise HTTPException(status_code=403, detail="Signup is turned off on this server.")
    email = body.email.strip().lower()
    if problem := check_signup(email, body.password):
        raise HTTPException(status_code=400, detail=problem)
    name = body.name.strip()
    if not name or len(name) > MAX_NAME:
        raise HTTPException(status_code=400, detail="Enter your name.")

    # Counted from the audit log, like the sign-in lockout, so no extra table is needed.
    recent = db.scalar(
        select(func.count())
        .select_from(AuditEvent)
        .where(
            AuditEvent.action == "signup",
            AuditEvent.created_at >= datetime.now(UTC) - timedelta(hours=1),
        )
    )
    if (recent or 0) >= s.signups_per_hour:
        raise HTTPException(status_code=429, detail="Too many new accounts. Try again later.")

    if db.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    ws = Workspace(name=default_workspace_name(name, body.organization))
    db.add(ws)
    db.flush()
    user = User(
        workspace_id=ws.id,
        email=email,
        name=name,
        password_hash=auth.hash_password(body.password),
        role="admin",
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:  # the same email signed up a moment ago, in another request
        db.rollback()
        raise HTTPException(
            status_code=409, detail="An account with this email already exists."
        ) from None
    auth.audit(db, user, ws.id, "signup")
    db.commit()
    _start_session(response, user)
    return UserOut(id=str(user.id), email=user.email, name=name, role=user.role, workspace=ws.name)


@router.post("/logout", status_code=204)
def logout(response: Response):
    response.delete_cookie(auth.COOKIE_NAME)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(auth.current_user), db: Session = Depends(get_db)):
    return _user_out(db, user)


# The Account page: what a signed-in person can change about themselves and their workspace.


@router.patch("/me", response_model=UserOut)
def update_profile(
    body: ProfileIn, user: User = Depends(auth.current_user), db: Session = Depends(get_db)
):
    name = body.name.strip()
    if not name or len(name) > MAX_NAME:
        raise HTTPException(status_code=400, detail="Enter a name of up to 100 characters.")
    user.name = name
    auth.audit(db, user, user.workspace_id, "profile_change")
    db.commit()
    return _user_out(db, user)


@router.post("/password", status_code=204)
def change_password(
    body: PasswordIn, user: User = Depends(auth.current_user), db: Session = Depends(get_db)
):
    if not auth.verify_password(user.password_hash, body.current_password):
        raise HTTPException(status_code=400, detail="The current password is not right.")
    if problem := check_signup(user.email, body.new_password):
        raise HTTPException(status_code=400, detail=problem)
    user.password_hash = auth.hash_password(body.new_password)
    auth.audit(db, user, user.workspace_id, "password_change")
    db.commit()


@router.patch("/workspace", response_model=UserOut)
def rename_workspace(
    body: WorkspaceIn,
    user: User = Depends(auth.require_role("admin")),
    db: Session = Depends(get_db),
):
    name = body.name.strip()
    if not name or len(name) > 200:
        raise HTTPException(
            status_code=400, detail="Enter a workspace name of up to 200 characters."
        )
    ws = db.get(Workspace, user.workspace_id)
    ws.name = name
    auth.audit(db, user, user.workspace_id, "workspace_rename")
    db.commit()
    return _user_out(db, user)
