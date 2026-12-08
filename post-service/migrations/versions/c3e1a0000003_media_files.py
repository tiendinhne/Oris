"""media files trong database (MEDIA_STORAGE=db)

Revision ID: c3e1a0000003
Revises: b2d0de000002
Create Date: 2026-12-07 20:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c3e1a0000003'
down_revision: Union[str, Sequence[str], None] = 'b2d0de000002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'media_files',
        sa.Column('name', sa.String(length=40), nullable=False),
        sa.Column('owner_id', sa.UUID(), nullable=False),
        sa.Column('size', sa.Integer(), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('name'),
    )


def downgrade() -> None:
    op.drop_table('media_files')
