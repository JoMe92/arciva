# Local Test Fixtures

Place private or large real-world image fixtures in `backend/tests/fixtures/local/`.

- That directory is gitignored so personal photos are never committed to this public repository.
- Tests in `backend/tests/test_local_fixtures.py` automatically run against all supported images in `local/` when present and skip cleanly in CI when absent.
