"""A display name for each person, and better names for personal workspaces.

Signup used to name a workspace after the email domain when no organization was given, so a
Gmail user saw "gmail.com" in the sidebar. Workspaces named after a public mail domain are renamed
to "<name>'s workspace", using the part of the address before the @. A company domain (such as
northwind.example) is left alone, because it does name the organization.

Revision ID: 0009
Revises: 0008
"""

import sqlalchemy as sa

from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

# Public mail services: a workspace named after one of these names no organization.
PUBLIC_DOMAINS = (
    "gmail.com",
    "googlemail.com",
    "outlook.com",
    "hotmail.com",
    "live.com",
    "msn.com",
    "yahoo.com",
    "icloud.com",
    "me.com",
    "proton.me",
    "protonmail.com",
    "aol.com",
)


def upgrade() -> None:
    op.add_column("user", sa.Column("name", sa.String(200), nullable=True))
    domains = ", ".join(f"'{d}'" for d in PUBLIC_DOMAINS)
    op.execute(
        f"""
        UPDATE workspace w
        SET name = initcap(split_part(u.email, '@', 1)) || '''s workspace'
        FROM "user" u
        WHERE u.workspace_id = w.id
          AND u.role = 'admin'
          AND lower(w.name) = split_part(u.email, '@', 2)
          AND lower(w.name) IN ({domains})
        """
    )


def downgrade() -> None:
    # Renamed workspaces keep their new names; only the column goes.
    op.drop_column("user", "name")
