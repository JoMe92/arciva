# Rules for coding agents

For AI assistants that change this repository. [Contributing](contributing/conventions.md) applies as well; this page adds what agents often get wrong.

## Before you change something

- Read the specification of the topic in `openspec/specs`. It describes the current behaviour and is binding.
- Read the code around the change and follow its style.
- In a new worktree, run `python3 tools/setup_worktree.py`. It takes seconds, because all worktrees share the built native module and the packages. Do not use the environment of another checkout, and do not run `cargo build` or `pip install ./native` only to test Python.
- The reference machine is a Raspberry Pi 5. Phone and desktop are equally important.

## Rules

- **Privacy:** the repository is public. Never commit photos of users, screenshots that show them, `.env` files or tokens.
- **Accounts:** limit every query to the current user, and add a test with a second account.
- **Originals:** never change the image data in `originals/`.
- **Structure:** routes in `routers/`, logic in `services/`, image processing with much computation in `native/`, what only a phone can do in `mobile/`.
- **Database:** there is no Alembic. Add new columns to `models.py` and to `ADDED_COLUMNS` in `schema_utils.py`, for PostgreSQL and SQLite.
- **Settings:** new ones go into `Settings` in `deps.py`, the templates and [Configuration](configuration.md). Never write secrets into the code.
- **Python:** type hints everywhere, `list[int]` instead of `List[int]`, 88 characters.
- **Errors:** answer with a fitting status code and a clear message, without internal details. Never log passwords or tokens.
- **Comments:** explain why, not what.
- **Interface:** start with the [task index](design-system/README.md#start-with-a-task), [prepare a change brief](design-system/development.md#start-from-a-task) (`node tools/design-brief.mjs --list`) and [check the path by name and state](design-system/agents.md#building-and-reviewing). Build from the components, classes and tokens of the design system. If something is missing, add it there first. Name its [rules](design-system/rules.md) by their number in reviews, findings and pull requests, and [review](design-system/reviewing.md) the state that will be changed, not an older checkout.
- **Processes:** other instances of Arciva may run on the same machine, among them the one of the user. Remember the PID of each process you start, and end only that one. Never use `pkill -f` or `killall`: the pattern also matches the worker of the user, and new photos then stay in the queue.
- **Dependencies:** use pnpm 12. Do not commit a lockfile that another version has rewritten.
- For **UX/UI reviews**, plan the [cases and profiles](design-system/reviewing.md#plan-the-review) before running them. Use the [report template](design-system/review-report.md) for a full review, include every finding and gap, and distinguish a complete report from fixes independently verified after integration (REVIEW-1 to REVIEW-10).

## When to test

- While editing, run the smallest test that demonstrates the change. For a bug, reproduce it first. Rerun the affected tests after a fix. Keep tests independent of real photos, services and wall-clock delays. Use `python tools/check.py --focus <test files>` to group related files. On a shared machine, [coordinate runs](contributing/local-checks.md#sharing-a-machine) with `--if-idle`. Exit 75 means no checks ran.
- Before handoff, use the [check guide](contributing/conventions.md#checks). Start with `python tools/check.py --plan`. Add relevant test files and run the plan once on the final changes. A plan alone tests nothing.
- Check every affected part. The script cannot infer which behaviour a test covers. Add missing cases, including both sides of a changed contract. Use the full checks for shared or risky changes as described in the guide.
- On a shared machine, keep heavy suites and builds sequential. If several agents share a task, each runs its focused tests and one runs the combined checks. Reuse passing results only for unchanged inputs and the same environment. Never stop someone else's run.

## Before you finish

1. Check the final diff against the test results. Include commands, failures and checks left to CI in your report.
2. Update specification and documentation if behaviour, API or settings changed.
3. Use [Conventional Commits](contributing/conventions.md#commits-and-pull-requests).
4. Report honestly what you tested and what you did not.
