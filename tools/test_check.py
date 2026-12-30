"""Regression tests for the local checks and the frontend PR workflow."""

import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from tools import check


class CheckTests(unittest.TestCase):
    def test_all_local_changes_including_both_sides_of_rename(self) -> None:
        with tempfile.TemporaryDirectory() as repo:

            def git(*args: str) -> str:
                return subprocess.check_output(["git", "-C", repo, *args], text=True)

            git("init", "-q")
            for name in ("before", "edited"):
                Path(repo, name).touch()
            git("add", ".")

            def commit(message: str) -> None:
                git(
                    "-c",
                    "commit.gpgSign=false",
                    "-c",
                    "user.name=Test",
                    "-c",
                    "user.email=test@example.org",
                    "commit",
                    "-qm",
                    message,
                )

            commit("initial")
            Path(repo, "committed").touch()
            git("add", "committed")
            commit("change")
            git("mv", "before", "after")
            Path(repo, "edited").write_text("new")
            Path(repo, "new file").touch()
            with patch.object(check, "git", git):
                self.assertEqual(
                    check.changed_files("HEAD^1", "HEAD"),
                    ({"committed"}, set()),
                )
                self.assertEqual(
                    check.changed_files("HEAD"),
                    ({"before", "after", "edited", "new file"}, {"edited"}),
                )

    def test_prefers_the_active_environment_over_the_one_of_the_checkout(self) -> None:
        with tempfile.TemporaryDirectory() as repo, patch.dict("os.environ"):
            os.environ.pop("CONDA_PREFIX", None)
            own = Path(repo, ".venv", "bin", "python")
            with (
                patch.object(check, "__file__", str(Path(repo, "tools", "check.py"))),
                patch.object(check.sys, "base_prefix", "/usr"),
                patch.object(check.sys, "prefix", "/usr"),
            ):
                self.assertEqual(check.python(), sys.executable)
                own.parent.mkdir(parents=True)
                own.touch()
                self.assertEqual(check.python(), str(own.resolve()))
                with patch.object(check.sys, "prefix", "/active"):
                    self.assertEqual(check.python(), sys.executable)

    def test_backend_test_names_need_only_two_frontend_files(self) -> None:
        paths = {"backend/tests/test_accounts.py", "backend/app/models.py"}
        self.assertEqual(set(check.frontend_pr(paths, set()).split()), check.RULES)

    def test_editing_a_test_in_place_does_not_need_vitest(self) -> None:
        paths = {"backend/tests/test_accounts.py"}
        self.assertEqual(check.frontend_pr(paths, paths), "none")
        self.assertEqual(
            check.frontend_pr(paths | {"frontend/src/x.ts"}, paths), "full"
        )
        self.assertIn(
            "designSystem.test.ts",
            check.frontend_pr(paths | {"docs/design-system/rules.md"}, paths),
        )
        self.assertFalse(any("pnpm" in cmd for cmd in check.plan(paths, paths, set())))

    def test_external_inputs_combine_and_filters_match_real_tests(self) -> None:
        paths = {
            "docs/design-system/rules.md",
            "docs/user-guide/shortcuts.md",
            "backend/tests/fixtures/edit_fields.json",
            "backend/app/knowledge/film_profiles.json",
        }
        tests = check.frontend_pr(paths, set()).split()
        self.assertIn(check.DESIGN + "designSystem.test.ts", tests)
        self.assertIn("src/shared/__tests__/shortcuts.test.ts", tests)
        self.assertIn("src/shared/library/__tests__/", tests)
        self.assertIn("src/shared/api/__tests__/newEdits.test.ts", tests)
        self.assertTrue(any("filmsOfAssistant" in name for name in tests))
        self.assertTrue(any("templatesOfAssistant" in name for name in tests))
        for test in tests:
            self.assertTrue(Path("frontend", test).exists(), test)

    def test_mixed_or_unknown_changes_keep_full_ci(self) -> None:
        for path in (
            "frontend/src/index.css",
            "Dockerfile",
            "pnpm-lock.yaml",
            "tools/check.py",
            "unknown",
        ):
            self.assertEqual(
                check.frontend_pr({"backend/tests/test_old.py", path}, set()), "full"
            )
        self.assertEqual(check.frontend_pr(set(), set()), "full")

    def test_plain_docs_do_not_start_app_tests(self) -> None:
        self.assertEqual(
            check.plan({"docs/Agents.md"}, set(), set()),
            [["npm", "--prefix", "website", "test"]],
        )

    def test_source_needs_a_test_even_if_other_checks_apply(self) -> None:
        for path in ("backend/app/models.py", "frontend/src/locales/de/server.ts"):
            with self.assertRaises(ValueError):
                check.plan({path, "docs/Agents.md"}, set(), set())

    def test_deleted_test_is_not_run(self) -> None:
        deleted = "backend/tests/test_gone.py"
        other = "backend/tests/test_accounts.py"
        commands = check.plan({deleted}, set(), {other})
        self.assertNotIn(deleted, sum(commands, []))
        self.assertIn(other, commands[0])
        self.assertTrue(check.RULES.issubset(commands[1]))

    def test_changed_tests_are_automatic_and_not_repeated(self) -> None:
        test = "frontend/" + check.DESIGN + "rules.test.ts"
        commands = check.plan({test}, set(), {test})
        self.assertEqual(len(commands), 2)
        self.assertIn("eslint", commands[0])
        self.assertEqual(commands[1].count(test.removeprefix("frontend/")), 1)
        self.assertIn("--run", commands[1])

    def test_interface_checks_are_targeted(self) -> None:
        selected = {"frontend/src/shared/trapTab.test.tsx"}
        commands = check.plan({"frontend/src/visitor/useGallery.ts"}, set(), selected)
        controls = "backend.tests.test_translations.TestControls"
        translations = "backend.tests.test_translations.TestTranslations"
        self.assertIn([sys.executable, "-m", "unittest", controls], commands)
        self.assertNotIn("pytest", sum(commands, []))
        commands = check.plan({"frontend/src/locales/de/server.ts"}, set(), selected)
        self.assertIn(
            [sys.executable, "-m", "unittest", controls, translations], commands
        )
        self.assertEqual(
            check.plan({"native/src/profiles.json"}, set(), set()),
            [[sys.executable, "-m", "unittest", translations]],
        )

    def test_native_translations_use_the_source_checks(self) -> None:
        for path in [
            "mobile/android/app/src/main/res/values-de/strings.xml",
            "mobile/ios/App/de.lproj/InfoPlist.strings",
            "mobile/ios/App/PageController.swift",
        ]:
            with self.subTest(path=path):
                self.assertEqual(
                    check.plan({path}, set(), set()),
                    [
                        [
                            sys.executable,
                            "-m",
                            "unittest",
                            "backend.tests.test_translations.TestTranslations",
                        ]
                    ],
                )

    def test_mixed_checks_share_one_pytest_and_do_not_repeat_text_tests(self) -> None:
        paths = {"frontend/src/locales/de/server.ts"}
        tests = {
            "frontend/src/shared/trapTab.test.tsx",
            "backend/tests/test_accounts.py",
        }
        commands = check.plan(paths, set(), tests)
        self.assertEqual([cmd[2] for cmd in commands if "-m" in cmd], ["pytest"])
        for case in ("TestControls", "TestTranslations"):
            self.assertIn(f"{check.TEXTS}::{case}", sum(commands, []))
        commands = check.plan(paths, set(), tests | {check.TEXTS})
        inputs = [p for p in sum(commands, []) if p.startswith(check.TEXTS)]
        self.assertEqual(inputs, [check.TEXTS])

    def test_focus_batches_only_the_named_files_without_a_diff(self) -> None:
        first = "frontend/src/shared/trapTab.test.tsx"
        second = "frontend/" + check.DESIGN + "rules.test.ts"
        with (
            patch(
                "sys.argv", ["check.py", "--focus", first, second, first, check.TEXTS]
            ),
            patch.object(check, "git") as git,
            patch("builtins.print"),
            patch.object(subprocess, "run") as run,
        ):
            run.return_value.returncode = 0
            self.assertEqual(check.main(), 0)
            git.assert_not_called()
            self.assertEqual(run.call_count, 2)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertEqual(
                commands[0][1:], ["-m", "unittest", "backend.tests.test_translations"]
            )
            self.assertIn("--run", commands[1])
            self.assertEqual(commands[1].count(first.removeprefix("frontend/")), 1)
            self.assertIn(second.removeprefix("frontend/"), commands[1])

    def test_focus_requires_files_and_cannot_change_the_base(self) -> None:
        for args in ([], ["--base", "HEAD"], ["frontend/src/main.tsx"]):
            with (
                patch("sys.argv", ["check.py", "--focus", *args]),
                patch("sys.stderr"),
                self.assertRaises(SystemExit) as exit,
            ):
                check.main()
            self.assertEqual(exit.exception.code, 2)

    def test_busy_slot_is_not_a_pass_and_is_released_on_failure(self) -> None:
        with (
            tempfile.TemporaryDirectory() as repo,
            patch.object(check, "git", return_value=repo) as git,
            patch.object(subprocess, "run") as run,
            patch("builtins.print"),
        ):
            commands = [["example"]]
            self.assertEqual(check.run(commands, preview=True, if_idle=True), 0)
            git.assert_not_called()
            with (Path(repo) / "arciva-check.lock").open("a+b") as owner:
                self.assertTrue(check.reserve(owner.fileno()))
                self.assertEqual(check.run(commands, preview=False, if_idle=True), 75)
                run.assert_not_called()
            run.return_value.returncode = 7
            self.assertEqual(check.run(commands, preview=False, if_idle=True), 7)
            git.assert_called_with("rev-parse", "--git-common-dir")
            run.return_value.returncode = 0
            self.assertEqual(check.run(commands, preview=False, if_idle=True), 0)

    def test_plan_never_runs_checks_and_a_failure_stops_the_run(self) -> None:
        with (
            patch("sys.argv", ["check.py", "--plan"]),
            patch("builtins.print"),
            patch.object(check, "git", return_value="base"),
            patch.object(
                check, "changed_files", return_value=({"docs/Agents.md"}, set())
            ),
            patch.object(subprocess, "run") as run,
        ):
            self.assertEqual(check.main(), 0)
            run.assert_not_called()
            run.return_value.returncode = 7
            with patch("sys.argv", ["check.py"]):
                self.assertEqual(check.main(), 7)
            run.assert_called_once_with(["git", "diff", "--check", "base"])
