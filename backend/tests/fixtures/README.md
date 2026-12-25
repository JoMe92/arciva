# Local Test Fixtures

Place private or large real-world image fixtures in `backend/tests/fixtures/local/`.

- That directory is gitignored so personal photos are never committed to this public repository.
- Tests in `backend/tests/test_local_fixtures.py` automatically run against all supported images in `local/` when present and skip cleanly in CI when absent.

`drive-of-an-arm-server` is the drive of an Arciva 0.50.0 on a Raspberry Pi: an invented photo, the mask of an edit, and a backup of the database. The tests restore it on every system that CI knows, so also on x64 and Windows.
