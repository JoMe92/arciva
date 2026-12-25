"""Every reference has an index. Without it, deleting a row reads the whole other table."""

from sqlalchemy import PrimaryKeyConstraint, UniqueConstraint

from backend.app.db import Base
from backend.app import models  # noqa: F401  fills Base.metadata


def _first_columns(table) -> set[str]:
    """Columns with which an index begins that has a row for each value."""
    first = set()
    for index in table.indexes:
        if index.info.get("dialect") is None and index.columns:
            first.add(list(index.columns)[0].name)
    for constraint in table.constraints:
        if isinstance(constraint, (PrimaryKeyConstraint, UniqueConstraint)):
            if constraint.columns:
                first.add(list(constraint.columns)[0].name)
    return first | {column.name for column in table.columns if column.unique}


def test_references_can_be_followed_back():
    missing = [
        f"{table.name}.{key.parent.name}"
        for table in Base.metadata.sorted_tables
        for key in table.foreign_keys
        if key.parent.name not in _first_columns(table)
    ]
    assert not missing
