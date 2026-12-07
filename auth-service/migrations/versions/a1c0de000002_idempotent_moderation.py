"""ghi kiem duyet idempotent: moi bai chi tinh vi pham mot lan, moi (action, target) chi ghi nhat ky mot lan

Revision ID: a1c0de000002
Revises: a1c0de000001
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'a1c0de000002'
down_revision: Union[str, Sequence[str], None] = 'a1c0de000001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index('uq_violations_post', 'violations', ['post_id'], unique=True)
    op.create_index('uq_audit_logs_moderation_target', 'audit_logs', ['action', 'target_id'], unique=True,
                    postgresql_where=sa.text("action IN ('DELETE_POST', 'APPROVE_REPORT', 'DISMISS_REPORT')"))


def downgrade() -> None:
    op.drop_index('uq_audit_logs_moderation_target', table_name='audit_logs')
    op.drop_index('uq_violations_post', table_name='violations')
