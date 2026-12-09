"""pinned post

Revision ID: b2d0de000004
Revises: b2d0de000003
Create Date: 2026-12-09 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b2d0de000004'
down_revision: Union[str, Sequence[str], None] = 'b2d0de000003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('posts', sa.Column('pinned_at', sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column('posts', 'pinned_at')
