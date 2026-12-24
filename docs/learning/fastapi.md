# FastAPI

[FastAPI](https://fastapi.tiangolo.com/) turns Python functions into an HTTP API. It checks the input and creates the documentation at `/docs` from the type hints.

## A route

Simplified from `backend/app/routers/projects.py`:

```python
@router.get("/{project_id}", response_model=schemas.ProjectOut)
async def get_project(
    project_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    project = (
        await db.execute(
            select(models.Project).where(
                models.Project.id == project_id,
                models.Project.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project
```

Four things happen here:

- **Checking:** if `project_id` is not a UUID, FastAPI answers with 422 before the function runs.
- **Dependencies:** `Depends` provides a database session and the logged-in user. Without a login, the answer is 401. Tests can replace dependencies.
- **Ownership:** the query contains `user_id`. A project of somebody else looks like one that does not exist.
- **Output:** `response_model` limits the answer to the fields of the schema.

## async

`await` gives other requests a turn while this one waits for the database. The opposite is also true: a long calculation without `await` stops **all** requests. Move it to a thread:

```python
result = await asyncio.to_thread(slow_function, argument)
```

## Settings

`get_settings()` in `backend/app/deps.py` reads the environment variables and `.env` once, and checks them. All settings are explained in [Configuration](../configuration.md).

## Further reading

- [FastAPI tutorial](https://fastapi.tiangolo.com/tutorial/)
- [Pydantic](https://docs.pydantic.dev/)
- [Backend folder structure](backend-structure.md)
