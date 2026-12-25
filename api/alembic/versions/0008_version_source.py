"""remember where an imported version came from

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-27

`source_uri` is the address of the file in the customer's bucket (s3://bucket/key) and
`source_etag` is the object's ETag when it was imported. A later sync compares the ETag to decide
whether the file changed, without downloading it. Both stay empty for a file uploaded by hand.
"""

import sqlalchemy as sa

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("document_version", sa.Column("source_uri", sa.Text(), nullable=True))
    op.add_column("document_version", sa.Column("source_etag", sa.String(128), nullable=True))
    op.create_index("ix_document_version_source_uri", "document_version", ["source_uri"])


def downgrade() -> None:
    op.drop_index("ix_document_version_source_uri", table_name="document_version")
    op.drop_column("document_version", "source_etag")
    op.drop_column("document_version", "source_uri")
