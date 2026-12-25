"""The interface translates what the server says, so both have to know the same sentences."""

import ast
import re
from pathlib import Path

import pytest

_MAIN = Path(__file__).resolve().parents[2]
_TRANSLATIONS = sorted(_MAIN.glob("frontend/src/locales/*/server.ts"))
_VALUE = re.compile(r"\{[^{}]*\}")


def _sentences_of_the_server() -> set[str]:
    found = set()
    for folder in ("app", "worker", "helper", "desktop"):
        for path in (_MAIN / "backend" / folder).rglob("*.py"):
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                if isinstance(node, ast.Constant) and isinstance(node.value, str):
                    found.add(_VALUE.sub("{}", node.value))
                elif isinstance(node, ast.JoinedStr):
                    parts = (
                        part.value if isinstance(part, ast.Constant) else "{}"
                        for part in node.values
                    )
                    found.add("".join(map(str, parts)))
    return found


@pytest.mark.parametrize("path", _TRANSLATIONS, ids=lambda path: path.parent.name)
def test_translated_sentences_are_still_used(path: Path) -> None:
    keys = re.findall(r"^  '([^']+)':", path.read_text(encoding="utf-8"), re.MULTILINE)
    assert len(keys) > 100
    known = _sentences_of_the_server()
    assert [key for key in keys if _VALUE.sub("{}", key) not in known] == []
