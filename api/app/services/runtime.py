"""What one workspace is set to use now: its settings row, then models.yaml and the environment.

The api and the worker both read this, each time a job starts, so a change made on the Settings
page applies to the next scan without restarting anything. A workspace with no settings row uses
models.yaml.

Every function takes the workspace id, because several teams can share one server (open signup,
D68). Keys in .env belong to the server owner: only the workspace of ADMIN_EMAIL may use them, so
a stranger who signs up cannot spend the owner's credits. Every other workspace uses only the keys
saved on its own Settings page.
"""

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.session import get_engine
from app.models import Settings, User, Workspace
from app.services import secrets

log = logging.getLogger(__name__)

# Provider name -> the setting in .env that holds its key.
ENV_KEYS = {
    "openai": "openai_api_key",
    "anthropic": "anthropic_api_key",
    "cohere": "cohere_api_key",
}


def _row(ws: uuid.UUID | None) -> Settings | None:
    if ws is None:
        return None
    try:
        with Session(get_engine()) as db:
            row = db.scalars(select(Settings).where(Settings.workspace_id == ws)).first()
            if row:
                db.expunge(row)
            return row
    except Exception:  # noqa: BLE001 - the database being down must not hide the env fallback
        log.warning("could not read the settings table; using models.yaml and the environment")
        return None


def owner_workspace() -> uuid.UUID | None:
    """The server owner's workspace: the one ADMIN_EMAIL belongs to.

    If ADMIN_EMAIL is empty or unknown and the server has exactly one workspace, that one is the
    owner's (an install from before signup existed). Otherwise no workspace owns the .env keys.
    """
    email = get_settings().admin_email.strip().lower()
    try:
        with Session(get_engine()) as db:
            if email:
                ws = db.scalar(select(User.workspace_id).where(User.email == email))
                if ws:
                    return ws
            ids = db.scalars(select(Workspace.id).limit(2)).all()
            return ids[0] if len(ids) == 1 else None
    except Exception:  # noqa: BLE001
        log.warning("could not read the owner workspace")
        return None


def is_owner(ws: uuid.UUID | None) -> bool:
    return ws is not None and ws == owner_workspace()


def stored_data(ws: uuid.UUID | None) -> dict:
    row = _row(ws)
    return dict(row.data or {}) if row else {}


def stored_key(provider: str, ws: uuid.UUID | None) -> str | None:
    row = _row(ws)
    token = (row.secrets or {}).get(provider) if row else None
    return secrets.decrypt(token) if token else None


def env_key(provider: str, ws: uuid.UUID | None) -> str:
    """The .env key, but only for the owner's workspace. Empty for everyone else."""
    value = getattr(get_settings(), ENV_KEYS[provider])
    return value if value and is_owner(ws) else ""


def secret(provider: str, ws: uuid.UUID | None) -> str:
    """The key for a provider: the one saved on the Settings page, else the owner's .env key."""
    return stored_key(provider, ws) or env_key(provider, ws)


def key_source(provider: str, ws: uuid.UUID | None) -> str | None:
    if stored_key(provider, ws):
        return "settings"
    return "env" if env_key(provider, ws) else None
