# Contributing

Set up the project first: [Development setup](../backend/dev-guide.md).

## How a change comes in

1. Create a branch from `develop`, for example `feat/photo-notes`.
2. For changes in behaviour, read the matching specification in [`openspec/specs`](../../openspec/specs), and update it. Larger changes start as a proposal in `openspec/changes`.
3. Write the code with tests, and update the documentation. Changes that a user sees belong in the [user guide](../user-guide/README.md), with new pictures if needed (see [Website](../../website/README.md)), new settings in [Configuration](../configuration.md).
4. Run the [checks](#checks).
5. Open a pull request to `develop`. Say what changes, why, and how you tested it.

**The repository is public.** Never commit photos of real people or places, screenshots that show them, tokens, or `.env` files.

## Commits and pull requests

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, for example `feat(api): add project upload endpoint`. CI checks the title of the pull request.

Usual types: `feat`, `fix`, `refactor`, `docs`, `style`, `test`, `chore`, `perf`, `build`, `ci`, `revert`.

## Code

- **Python:** 3.12, type hints, `black` and `flake8` with 88 characters. Logic belongs in `services/`, not in `routers/`. Use `logging`, not `print`, and never log passwords or tokens.
- **TypeScript:** ESLint must pass. Requests belong in `src/shared/api/`, and the interface follows the [design system](../design-system/README.md). Every text passes through `t()` and has a German translation, see [Languages](../frontend/languages.md).
- **Rust:** `cargo fmt`, and no warnings from `clippy`. Image processing that needs much computing power belongs here and not in Python.
- **Both screen sizes:** check every change of the interface on a phone and a desktop.

## Checks

### During development

Run one failing example or test file while editing. For several related files, `--focus` groups them by test runner and ignores unrelated changes on the branch. See [fast local checks](local-checks.md) for shared machines and how to measure the result.

From the repository root with the development environment active, choose the example that fits the change.

```bash
python -m pytest -q backend/tests/test_accounts.py -x
pnpm --filter ./frontend test --run --maxWorkers=2 src/shared/trapTab.test.tsx
python tools/check.py --focus backend/tests/test_translations.py frontend/src/shared/trapTab.test.tsx
```

`python3 tools/setup_worktree.py` prepares [a fresh worktree](../backend/dev-guide.md#a-worktree-for-tests), and `.venv/bin/python` is then its environment.

Vitest without `--run` watches for changes in an interactive terminal. Use it for an editing session and stop it afterwards. Reuse installed packages. Install again after a dependency or lockfile change. Use [pnpm 12](../frontend/setup.md#install-the-packages) and run `npm ci` in `website/` before its first test.

### Before a pull request or handoff

For a localised change, check the changed files and the affected behaviour once. Leave off `--focus` so the final run includes the branch diff and checks for shared inputs.

```bash
python tools/check.py --plan
python tools/check.py
# Add existing tests when the change itself includes no test, or needs more coverage.
python tools/check.py backend/tests/test_accounts.py frontend/src/shared/trapTab.test.tsx
```

The helper compares with the common ancestor of `origin/develop` and your branch, including staged, unstaged and new files. Use `--base HEAD` for uncommitted changes only, or name another base. It prints each command and its duration and stops on failure. It runs the following checks in sequence:

- Black and flake8 on changed backend Python files, ESLint on changed TypeScript sources, changed and explicitly named test files, and checks for shared inputs such as translations and fixtures. Targeted pytest runs use one process, Vitest at most two workers. The tests of translations and controls run with the Python standard library when no other backend tests are needed.
- Website tests for changes under `docs/` or `website/` and for the frontend files the site uses. Design system pages also run the frontend tests that read them.
- The selection tests when you edit the helper. Run them directly with `python -m unittest tools.test_check`.

When Python or TypeScript changes without a test in that part, pass a test file explicitly. Review the plan for omissions. A changed test can cover only one of several changes. For Rust, mobile, packaging and workflows, check the affected part separately. For text outside the website with no executable examples, review links and run `git diff --check`.

### When to run full checks

Run the full checks below for each affected part when changing shared infrastructure (database schema, account isolation, common test setup, dependencies or build configuration), when the impact is unclear, or when CI will not cover it. For a failure, isolate it first and rerun the affected checks after the fix. For a narrow change with passing focused tests, leave the full suite and production builds to CI. Check the results before merging. A full run on the same inputs already includes its focused tests.

| Part | Commands |
| --- | --- |
| Backend, in `backend/` | `black --check .`, `flake8 .`, `pytest -q` |
| Rust, in `native/` | `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings`, `cargo test --locked` |
| Android, in `mobile/android/`, not on ARM | `./gradlew lintDebug testDebugUnitTest` |
| Website, in `website/` | `npm ci`, `npm test` |
| Frontend, in the main folder | `pnpm --filter ./frontend lint`, `pnpm --filter ./frontend build`, `pnpm --filter ./frontend test --run` |

The first run of the Rust checks builds all packages. Worktrees can share them with `export CARGO_TARGET_DIR=~/.cache/arciva-dev/target`.

CI uses `black` 24.3.0. It runs the backend tests in several processes, and those marked `alone` afterwards, see [Test](../backend/dev-guide.md#test). If a frontend test starts reading a file outside `frontend/`, update the workflow paths and `external_tests` in `tools/check.py` together.

## CI

| Workflow | Task |
| --- | --- |
| `backend-ci.yml` | Checks the style and the Rust module, and beside that runs the backend tests with SQLite and with PostgreSQL. Only pushes to `develop` and `main` save the built Rust packages, and pull requests use those |
| `frontend-ci.yml` | For pull requests confined to backend, docs and specifications, run only the frontend tests that read those inputs. The design rules only read the names of Python tests, so editing one in place needs no frontend run. Other matching changes and pushes to develop and main run lint, tests and both builds, including the [Dockerfile](../installation.md#option-a-build-it-yourself). |
| `interface-texts.yml` | Checks translations and control names using only Python and the checked-out sources |
| `android.yml` | Builds the app for Android, tests it in an emulator, and attaches it to a release |
| `docker-check.yml` | On an amd64 and an arm64 computer, builds the image, reads photos in it, and starts it like on a server (`tools/image/check.sh`). Also builds and starts the [gallery host](../gallery-host.md) |
| `codeql.yml` | Looks for security holes in our own code: Python, TypeScript, Rust and the workflows |
| `sbom.yml` | Lists all packages (SBOM), and looks for known vulnerabilities in them |
| `commit-lint.yml` | Title of the pull request |
| `release-drafter.yml` | Draft of the release notes |
| `docker-release.yml` | Publishes the image, and the one of the gallery host as a package of its own. Then checks that everybody can load the latter (`tools/image/is_public.sh`) |
| `ios.yml` | Builds and tests the app for iPhone. Runs only when it is started by hand |
| `desktop.yml` | Builds and tests the desktop application for Windows and Linux, and attaches it to a release. If a pull request changes only `frontend/`, it uses only `linux-x64`, and of the backend tests only those that read the interface |
| `ci-cache.yml` | Builds the native module for `desktop.yml` and the photo renderer for `android.yml`, and downloads the packages of the desktop, so that pull requests do not have to. Releases do not use this |
| `website.yml` | Checks the website of the user guide, and publishes it from `main` |

A new commit ends the checks of the one before it, in a pull request and on `develop`. On `main`, every commit is checked to the end.

You can run a workflow on your machine with [act](https://github.com/nektos/act), which is part of the Pixi environment and needs Docker:

```bash
pixi run act -W .github/workflows/backend-ci.yml
```

### Findings in our own code

`codeql.yml` shows its findings at the pull request and under **Security → Code scanning**. A new one that is at least high makes the check **CodeQL** fail. Fix it, or close it there as a false positive with a reason. Do not merge with an open one.

### SBOM and vulnerabilities

`sbom.yml` creates two lists, each as CycloneDX and SPDX: `source` with the packages of the lockfiles (interface, backend, native module, desktop, Android app, website, actions), and `image` with what is installed in the Docker image for amd64. [Grype](https://github.com/anchore/grype) compares them with the known vulnerabilities.

It runs for pull requests that change packages, for every push to `develop` and `main`, every Monday for `main`, and every night for the published image. All findings are in the summary of the run and, except for pull requests, under **Security → Code scanning**. The run fails if a finding is **high or critical and has a fix**:

1. Update the package. The system packages of the image are new with every build. If one of them has such a finding at night, `sbom.yml` starts `docker-release.yml` for the newest version by itself, which publishes the same version with fixed packages.
2. If Arciva is not affected, add the vulnerability to `.grype.yaml`, with the reason.

On your machine, with [Syft](https://github.com/anchore/syft), Grype, `jq` and Java:

```bash
(cd mobile/android && ./gradlew -q -I ../../tools/sbom/android-lock.init.gradle \
  :app:dependencies --configuration releaseRuntimeClasspath --write-locks > /dev/null)
tools/sbom/create.sh dir:. source
tools/sbom/check.sh source
```

## Releases

1. Set the new version in `backend/app/version.py`, `frontend/package.json`, `native/Cargo.toml` and `native/Cargo.lock`, and merge `develop` into `main` as `chore: release vX.Y.Z`. Use a merge commit, not a squash, so that `main` has the whole history. Then merge `main` back into `develop`, also with a merge commit.
2. Publish the GitHub release with the tag `vX.Y.Z`.
3. `docker-release.yml` runs `docker-check.yml` first. Then it builds the image for amd64 and arm64 and publishes it as `ghcr.io/jome92/arciva` with the version and `latest`, and the gallery host as `ghcr.io/jome92/arciva-gallery-host`. If **Everybody can load the gallery host** fails, nobody can set one up at Fly.io with this version: the package is private, as every new one. Open it at GitHub under **Packages → arciva-gallery-host → Package settings → Change visibility**, and run the job again. A public package can never be made private again.
4. `desktop.yml` attaches the desktop packages with their checksums. If one is missing, run its failed jobs again within a day: `gh run rerun <ID> --failed`. Later, run the whole workflow again.
5. `android.yml` attaches the [signed app](../mobile/android.md#signed-app) `arciva-android.apk` and its checksum `arciva-android.apk.sha256`. The user guide links to the one of the newest release.
6. `docker-release.yml` also attaches the SBOMs of the source code and the image. The check from step 3 stops the image if it finds a serious vulnerability with a fix: update the package, and publish a new version.

## Decisions

Record decisions that shape the architecture as a [decision record](../architecture/adrs/README.md).
