# Database with SQLAlchemy

[SQLAlchemy 2](https://docs.sqlalchemy.org/) connects Python classes with database tables. The same code works with PostgreSQL and SQLite.

## Tables

Every table is a class in `backend/app/models.py`:

```python
class Look(Base):
    __tablename__ = "looks"

    id: Mapped[uuid.UUID] = mapped_column(GUID, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(60), nullable=False)
```

## Queries

A session is a conversation with the database. In routes, `Depends(get_db)` provides it. Elsewhere, open one yourself:

```python
async with SessionLocal() as db:
    result = await db.execute(
        select(models.Look).where(models.Look.user_id == user_id)
    )
    looks = result.scalars().all()
```

Changes are only saved after `await db.commit()`.

Photos in the trash are left out of queries automatically. Code that needs them sets the execution option `include_deleted=True`.

## Changing the tables

Arciva has no migration tool. At every start, `ensure_base_schema()` compares the database with the models and adds what is missing. New columns must also be listed in `ADDED_COLUMNS`. Read [Change the database](../backend/dev-guide.md#change-the-database) before you change a model.

## Differences between the databases

- JSON columns are written as `JSON().with_variant(JSONB, "postgresql")`.
- SQLite allows only one writer at a time, so keep transactions short.
- Test queries with special functions on both.
