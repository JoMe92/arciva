# Fast local checks

Aim for a short path to the first failing example, then one complete check of the change. The [check guide](conventions.md#checks) defines the coverage required before handoff.

## While editing

- For one failure, use a pytest node ID with `-x` or Vitest with a file and `-t` for the test name. In an interactive session, keep Vitest in watch mode while editing that file. Stop it afterwards.
- To run related files together, use `python tools/check.py --focus` followed by their paths from the repository root. This starts each test runner once, ignores the branch diff and leaves lint, builds and other tests for the final check. Add `--plan` to see the commands without running them.
- To check the assistant's labels and server translations in a frontend checkout, run `python -S -m unittest backend.tests.test_translations` with Python 3.12. This needs no server packages, native build or database. Pytest also collects the same six tests.
- Reuse the installed packages in each checkout. Keep separate dependency folders for worktrees. A shared package store can supply the files without sharing mutable build outputs.

## Sharing a machine

On a four-core Raspberry Pi with several tasks, start with one group of tests at a time. Use this command in each participating worktree.

```bash
python tools/check.py --if-idle --focus frontend/src/shared/trapTab.test.tsx
```

The operating system locks one file in the common Git directory until the command exits. This coordinates **only** runs with `--if-idle` in worktrees of the same clone. Independent clones, watchers, direct test commands and builds run separately. Agree on one runner for heavy suites and builds.

If the slot is busy, exit code **75** means **nothing ran**. Continue other work and group outstanding files in the next run. Avoid polling or queuing one command per edit. When several agents work on one task, have one run the combined plan on the integrated changes. Include any deferred files. Run the final plan without `--focus` and check its result.

On a dedicated machine, omit `--if-idle`. Keep the same test selection. Before increasing parallelism for a full suite, measure both elapsed time and peak memory on that machine. The focused runner uses at most two Vitest workers and one pytest process.

## Where the time went

We compared each of the last 100 first-parent GitHub PR merge commits through `e006ba4e0` with its first parent, counting both sides of renames. Applying the local file filters to those diffs gives the following estimates.

| Changes | Older 50 | Newer 50 |
| --- | ---: | ---: |
| TypeScript or TSX in frontend/src | 28 | 39 |
| Backend Python | 27 | 18 |
| Controls or translation checks without a backend Python change | 15 | 26 |
| Exactly one changed frontend test file | 7 | 17 |

Rows overlap. These are potential checks inferred from paths. Developers may add more tests. Of the 41 candidates for Python-only checks, 13 needed just the guide labels and 28 included translations. This is why the local plan avoids starting the server test environment for those checks. The frontend source checks keep Vite's file selection, read the matching files as text and parse each TypeScript source once for the two translation checks.

## Repeating the measurements

Use two checkouts at the same application revision with the same dependencies, one with the test changes and one without. Keep compilation and installation separate. Compare the same tests with the same worker count, alternating checkouts. On a busy machine, record CPU time alongside elapsed time. Record waiting for a shared runner separately.

```bash
python -S -m unittest backend.tests.test_translations.TestControls
python -S -m unittest backend.tests.test_translations
pnpm --filter ./frontend test --run --maxWorkers=1 src/locales/__tests__/texts.test.ts
pnpm --filter ./frontend test --run --maxWorkers=1 src/design-system/__tests__/rules.test.ts src/design-system/__tests__/ruleNumbers.test.ts src/design-system/__tests__/designSystem.test.ts
```

For the older backend baseline, run `python -m pytest -q backend/tests/test_agent_tools.py::test_explains_only_controls_that_exist`, adding `backend/tests/test_translations.py` for the combined run. Compare the number of cases and check that a deliberately stale label still fails in a disposable checkout. A faster focused run leaves the full checks for shared or risky changes in place.
