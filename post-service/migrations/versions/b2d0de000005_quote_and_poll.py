"""quote and poll

Revision ID: b2d0de000005
Revises: b2d0de000004
Create Date: 2026-12-09 17:30:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b2d0de000005'
down_revision: Union[str, Sequence[str], None] = 'b2d0de000004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('posts', sa.Column('quote_of_id', sa.UUID(), nullable=True))
    op.add_column('posts', sa.Column('poll_ends_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key('fk_posts_quote_of', 'posts', 'posts', ['quote_of_id'], ['id'])
    op.create_index('ix_posts_quote_of_id', 'posts', ['quote_of_id'])
    op.create_table(
        'poll_options',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('post_id', sa.UUID(), nullable=False),
        sa.Column('text', sa.String(length=60), nullable=False),
        sa.Column('position', sa.SmallInteger(), nullable=False),
        sa.Column('vote_count', sa.Integer(), server_default='0', nullable=False),
        sa.ForeignKeyConstraint(['post_id'], ['posts.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_poll_options_post_id', 'poll_options', ['post_id'])
    op.create_table(
        'poll_votes',
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('post_id', sa.UUID(), nullable=False),
        sa.Column('option_id', sa.UUID(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['post_id'], ['posts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['option_id'], ['poll_options.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id', 'post_id'),
    )


def downgrade() -> None:
    op.drop_table('poll_votes')
    op.drop_index('ix_poll_options_post_id', table_name='poll_options')
    op.drop_table('poll_options')
    op.drop_index('ix_posts_quote_of_id', table_name='posts')
    op.drop_constraint('fk_posts_quote_of', 'posts', type_='foreignkey')
    op.drop_column('posts', 'poll_ends_at')
    op.drop_column('posts', 'quote_of_id')
