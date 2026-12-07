"""processed events (idempotent consumer)

Revision ID: c3e0de000001
Revises: ce3cd5139bc8
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'c3e0de000001'
down_revision: Union[str, Sequence[str], None] = 'ce3cd5139bc8'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'processed_events',
        sa.Column('event_id', sa.UUID(), nullable=False),
        sa.Column('processed_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('event_id'),
    )


def downgrade() -> None:
    op.drop_table('processed_events')
