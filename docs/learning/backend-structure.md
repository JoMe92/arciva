# Backend folder structure

```text
backend/
├── app/
│   ├── main.py          Creates the app: routes, CORS, tracing, web app delivery
│   ├── middleware.py    Security headers, limits, and who may ask at all
│   ├── deps.py          Settings and their checks
│   ├── db.py            Database connection, get_db()
│   ├── models.py        Tables
│   ├── schemas.py       Request and response types
│   ├── schema_utils.py  Brings the database up to date at the start
│   ├── security.py      Passwords, sessions, current user
│   ├── storage.py       Folders and names of the image files
│   ├── imaging.py       Calls exiftool and the Rust module
│   ├── adapters/        Connection to the RAW library
│   ├── decoding/        Processes of their own for the libraries that read photos
│   ├── routers/         Routes, one file for each topic
│   ├── services/        Logic, one file for each topic
│   └── utils/           Small helpers
├── worker/worker.py     Background jobs
├── desktop/             The desktop application
├── helper/              Program for a computer that helps the server
├── storage_agent/       Program for a storage at home
├── share/               The gallery host, a server of its own
├── tools/               Commands for the server, such as set_password
├── migrations/          Old SQL files, no longer run
├── tests/               pytest
├── requirements.in      Direct dependencies, those of the tests are in requirements-tests.in
└── requirements.txt     All of them with checksums, made from it
native/                  Rust image pipeline, installed as arciva_imaging
```

## Who does what

A request arrives in a **router**. It checks the input with a **schema** and finds out who is asking. A **service** does the work and uses the **models** for the database and `storage.py` for files. Services do not depend on HTTP, so the worker can use them too.

## Add a route

1. Describe the input and output in `schemas.py`.
2. Put the logic into a file in `services/`.
3. Add the route in the fitting file in `routers/`. A new file must also be registered in `main.py`.
4. Limit every query to the current user. If it changes something for the whole server, use `require_owner`.
5. Write a test, including one with a second account.

## Add a table or column

Follow [Change the database](../backend/dev-guide.md#change-the-database). There is no Alembic.
