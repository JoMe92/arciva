"""Asks Claude Code or Codex: the account choice or the server default.

Users sign in with the program's own command or the Codex device flow. Each
program stores credentials in its own folder for the account.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import json
import logging
import os
import re
import shlex
import shutil
import sys
import tempfile
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from datetime import datetime, timezone
from contextvars import ContextVar
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..deps import get_settings
from ..exiftool import NO_CONSOLE
from .app_settings import get_app_setting, set_app_setting

logger = logging.getLogger(__name__)

Program = Literal["claude", "codex"]
PROGRAMS: tuple[Program, ...] = ("claude", "codex")

STATUS_TIMEOUT_SECONDS = 15
ANSWER_TIMEOUT_SECONDS = 180
# Lines have the pictures the assistant looked at.
_LONGEST_LINE = 32 * 1024 * 1024

# With the time zone, as Codex writes in local time when a limit ends.
_KEPT_VARIABLES = ("PATH", "HOME", "LANG", "TZ")
if sys.platform == "win32":
    # Programs do not start there without some of these.
    _KEPT_VARIABLES += ("SYSTEMROOT", "COMSPEC", "PATHEXT", "TEMP", "TMP")
    _KEPT_VARIABLES += ("USERPROFILE", "APPDATA", "LOCALAPPDATA")

# Codex has no single switch for "only answer".
CODEX_TOOLS = (
    "shell_tool",
    "unified_exec",
    "view_image",
    "apps",
    "browser_use",
    "browser_use_external",
    "computer_use",
    "image_generation",
    "in_app_browser",
    "multi_agent",
    "goals",
)


#: Set where the answer is not urgent. Its program then gives way to imports and requests,
#: as starting it takes seconds of processor time on a small computer.
nobody_waits: ContextVar[bool] = ContextVar("nobody_waits", default=False)
_NICENESS = 10


class NotReady(Exception):
    """No answer at the moment, whatever the question."""


class NotSwitchedOn(NotReady):
    """The account does not use the AI functions, or does not any more."""


class SignedOut(NotReady):
    pass


class LimitReached(NotReady):
    def __init__(self, message: str, resets_at: datetime | None = None) -> None:
        super().__init__(message)
        #: Always in the future. ``None`` if the program did not say it.
        self.resets_at = resets_at


#: Not every limit is one of the plan: a request can also be too long, for example.
_PLAN_LIMIT = re.compile(
    r"\b(hit|reached) (your|its)\b.{0,60}\blimit"
    r"|\b(usage|session|weekly|rate|spend) limit|\bspend cap\b"
    r"|\bout of .{0,20}(usage|credits)\b|\b429\b|too many requests"
)
_CODEX_RESET = re.compile(
    r"try again at (?:([a-z]{3} \d{1,2})[a-z]{2}, (\d{4}) )?(\d{1,2}:\d{2} [ap]m)",
    re.IGNORECASE,
)


def _is_codex(program: Program | None = None) -> bool:
    return (program or get_settings().ai_program) == "codex"


def name(program: Program | None = None) -> str:
    return "Codex" if _is_codex(program) else "Claude Code"


def judge(program: Program | None = None) -> str:
    """Whose opinion of a photo it is, with the model if it is known."""
    settings = get_settings()
    model = settings.codex_model if _is_codex(program) else settings.claude_model
    return f"{name(program)} ({model})" if model else name(program)


def company(program: Program | None = None) -> str:
    """Who receives the photos."""
    return "OpenAI" if _is_codex(program) else "Anthropic"


def _executable(program: Program | None = None) -> str | None:
    """Services often lack the folder of the user in their search path."""
    settings = get_settings()
    wanted = settings.codex_path if _is_codex(program) else settings.claude_path
    return shutil.which(wanted) or shutil.which(
        wanted, path=str(Path.home() / ".local" / "bin")
    )


def installed(program: Program | None = None) -> bool:
    return _executable(program) is not None


def config_dir(user_id: UUID, program: Program | None = None) -> Path:
    root = Path(get_settings().ai_config_root)
    return root / ("codex" if _is_codex(program) else "claude") / str(user_id)


def _config_variable(program: Program | None = None) -> str:
    return "CODEX_HOME" if _is_codex(program) else "CLAUDE_CONFIG_DIR"


def sign_in_command(user_id: UUID, program: Program | None = None) -> str:
    # The server has no browser that could be opened.
    login = "login --device-auth" if _is_codex(program) else "auth login"
    variable = _config_variable(program)
    parts = (config_dir(user_id, program), _executable(program) or "")
    if sys.platform == "win32":  # For PowerShell
        folder, executable = (
            "'" + str(part).replace("'", "''") + "'" for part in parts
        )
        return (
            f"mkdir -Force {folder} | Out-Null; "
            f"$env:{variable}={folder}; & {executable} {login}"
        )
    folder, executable = (shlex.quote(str(part)) for part in parts)
    # Codex wants the folder to exist.
    return f"mkdir -p {folder} && {variable}={folder} {executable} {login}"


def _environment(user_id: UUID, program: Program | None = None) -> dict[str, str]:
    # Nothing else: neither secrets of the server nor an API key somebody else pays for.
    kept = {k: v for k in _KEPT_VARIABLES if (v := os.environ.get(k))}
    return {**kept, _config_variable(program): str(config_dir(user_id, program))}


async def _start(
    user_id: UUID,
    arguments: list[str],
    folder: Path | None = None,
    extra: dict[str, str] | None = None,
    program: Program | None = None,
) -> asyncio.subprocess.Process:
    executable = _executable(program)
    if executable is None:
        raise NotReady(f"{name(program)} is not installed on the server.")
    config = config_dir(user_id, program)
    config.mkdir(parents=True, exist_ok=True, mode=0o700)
    process = await asyncio.create_subprocess_exec(
        executable,
        *arguments,
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        env={**_environment(user_id, program), **(extra or {})},
        cwd=folder or config,
        limit=_LONGEST_LINE,
        creationflags=NO_CONSOLE,
    )
    if nobody_waits.get() and hasattr(os, "setpriority"):
        with contextlib.suppress(OSError):
            os.setpriority(os.PRIO_PROCESS, process.pid, _NICENESS)
    return process


async def _end(process: asyncio.subprocess.Process) -> None:
    if process.returncode is None:
        process.kill()
        await process.wait()


async def _run(
    user_id: UUID,
    arguments: list[str],
    *,
    folder: Path | None = None,
    stdin: bytes = b"",
    timeout: float,
    program: Program | None = None,
) -> tuple[int, bytes]:
    process = await _start(user_id, arguments, folder, program=program)
    try:
        output, _ = await asyncio.wait_for(process.communicate(stdin), timeout)
    except (asyncio.TimeoutError, asyncio.CancelledError):
        await _end(process)
        raise
    return process.returncode or 0, output


async def signed_in(user_id: UUID, program: Program | None = None) -> bool:
    codex = _is_codex(program)
    status = ["login", "status"] if codex else ["auth", "status"]
    try:
        code, output = await _run(
            user_id, status, timeout=STATUS_TIMEOUT_SECONDS, program=program
        )
        return code == 0 and (codex or json.loads(output).get("loggedIn") is True)
    except (NotReady, OSError, ValueError, asyncio.TimeoutError):
        return False


def _messages(output: bytes) -> Iterator[dict[str, Any]]:
    """The lines of the answer, the last one first."""
    for line in reversed(output.splitlines()):
        try:
            message = json.loads(line)
        except ValueError:
            continue
        if isinstance(message, dict):
            yield message


def _claude_limit(message: dict[str, Any]) -> dict[str, Any] | None:
    """The limit that refused the request. Claude Code tells it before the result."""
    info = message.get("rate_limit_info")
    if message.get("type") != "rate_limit_event" or not isinstance(info, dict):
        return None
    return info if info.get("status") == "rejected" else None


def _codex_reset(text: str) -> datetime | None:
    if not (found := _CODEX_RESET.search(text)):
        return None
    day, year, clock = found.groups()
    # Without a date, it is today.
    date = f"{day} {year}" if day else f"{datetime.now():%b %d %Y}"
    try:
        return datetime.strptime(f"{date} {clock}", "%b %d %Y %I:%M %p").astimezone()
    except ValueError:
        return None


def _limit_reached(
    text: str, limit: dict[str, Any] | None, program: Program
) -> LimitReached:
    kind, resets_at = "usage", _codex_reset(text)
    if limit:
        type_ = str(limit.get("rateLimitType") or "")
        if type_ == "five_hour":
            kind = "5-hour"
        elif type_.startswith("seven_day"):
            kind = "weekly"
        try:
            resets_at = datetime.fromtimestamp(limit["resetsAt"], timezone.utc)
        except (KeyError, TypeError, ValueError, OverflowError, OSError):
            resets_at = None
    if resets_at and resets_at <= datetime.now(timezone.utc):
        resets_at = None
    return LimitReached(
        f"The {kind} limit of your {name(program)} plan is reached.", resets_at
    )


def _refuse(
    text: str,
    program: Program,
    status: int | None = None,
    limit: dict[str, Any] | None = None,
) -> None:
    lower = text.lower()
    if status in (401, 403) or "/login" in lower or "logged in" in lower:
        raise SignedOut(f"Please sign in to {name(program)} again.")
    if "401 unauthorized" in lower:
        raise SignedOut(f"Please sign in to {name(program)} again.")
    # Too much to do for everybody, which passes sooner than a limit of the plan.
    busy = "not your usage limit" in lower
    if limit or (not busy and (status == 429 or _PLAN_LIMIT.search(lower))):
        raise _limit_reached(text, limit, program)
    if (
        busy
        or status in (500, 502, 503, 504, 529)
        or "stream disconnected" in lower
        or "exceeded retry limit" in lower
    ):
        raise NotReady(f"{name(program)} cannot be reached at the moment.")
    # Provider diagnostics can contain prompts or account details.
    raise ValueError(f"{name(program)} reported an error")


def read_claude(output: bytes) -> dict[str, Any]:
    result = next((m for m in _messages(output) if m.get("type") == "result"), None)
    if result is None:
        raise ValueError("Claude Code gave no answer")
    if result.get("is_error"):
        limit = next(filter(None, map(_claude_limit, _messages(output))), None)
        text = str(result.get("result") or "")
        _refuse(text, "claude", result.get("api_error_status"), limit)
    answer = result.get("structured_output")
    if not isinstance(answer, dict):
        raise ValueError("the answer has the wrong form")
    return answer


def read_codex(output: bytes) -> dict[str, Any]:
    for message in _messages(output):
        if message.get("type") in ("turn.failed", "error"):
            error = message.get("error") or message
            _refuse(str(error.get("message") or ""), "codex")
        item = message.get("item") or {}
        if item.get("type") == "agent_message" and item.get("phase") != "commentary":
            answer = json.loads(item.get("text") or "")
            if isinstance(answer, dict):
                return answer
            break
    raise ValueError("Codex gave no answer")


async def ask(
    user_id: UUID,
    *,
    instructions: str,
    text: str,
    schema: dict[str, Any],
    jpeg: bytes | None = None,
    timeout: float = ANSWER_TIMEOUT_SECONDS,
    program: Program | None = None,
    model: str = "",
) -> dict[str, Any]:
    """An answer in the form of the schema. Raises ``NotReady`` or ``ValueError``.

    Without a model, it is the one for photos.

    Whatever a photo or a text says: the program has no tools, so there is nothing it
    could do except answer.
    """
    ask_program = _ask_codex if _is_codex(program) else _ask_claude
    return await ask_program(user_id, instructions, text, schema, jpeg, timeout, model)


async def _ask_claude(user_id, instructions, text, schema, jpeg, timeout, model):
    content: list[dict[str, Any]] = [{"type": "text", "text": text}]
    if jpeg:
        data = base64.b64encode(jpeg).decode("ascii")
        source = {"type": "base64", "media_type": "image/jpeg", "data": data}
        content.insert(0, {"type": "image", "source": source})
    message = {"type": "user", "message": {"role": "user", "content": content}}
    arguments = [
        "--print",
        *("--input-format", "stream-json", "--output-format", "stream-json"),
        "--verbose",
        *("--tools", "", "--strict-mcp-config", "--setting-sources", ""),
        *("--safe-mode", "--no-session-persistence"),
        *("--model", model or get_settings().claude_model, "--effort", "low"),
        *("--json-schema", json.dumps(schema)),
        *("--system-prompt", instructions),
    ]
    stdin = json.dumps(message).encode() + b"\n"
    _, output = await _run(
        user_id, arguments, stdin=stdin, timeout=timeout, program="claude"
    )
    return read_claude(output)


async def _ask_codex(
    user_id: UUID,
    instructions: str,
    text: str,
    schema: dict[str, Any],
    jpeg: bytes | None,
    timeout: float,
    model: str,
) -> dict[str, Any]:
    # An empty folder of its own, as Codex reads files instead of arguments.
    with tempfile.TemporaryDirectory(prefix="arciva-codex-") as name_:
        folder = Path(name_)
        (folder / "schema.json").write_text(json.dumps(schema), encoding="utf-8")
        arguments = [*_codex_arguments(instructions), "--output-schema", "schema.json"]
        if model := model or get_settings().codex_model:
            arguments += ["--model", model]
        if jpeg:
            (folder / "photo.jpg").write_bytes(jpeg)
            arguments += ["--image", "photo.jpg"]
        _, output = await _run(
            user_id,
            [*arguments, "-"],
            folder=folder,
            stdin=text.encode(),
            timeout=timeout,
            program="codex",
        )
    return read_codex(output)


KEY_VARIABLE = "ARCIVA_AGENT_KEY"
#: Codex counts the whole call, whatever the tool reports meanwhile. Arciva itself ends
#: what does not go on. Claude Code allows about 28 hours, and five minutes without a sign
#: of life, see `agent_tools.SIGN_SECONDS`.
_TOOL_SECONDS = 24 * 60 * 60


#: Requests come minutes or days apart. Keeping what was read for an hour costs more than
#: it saves.
CHAT_ENVIRONMENT = {"FORCE_PROMPT_CACHING_5M": "1"}


async def work(
    user_id: UUID,
    *,
    instructions: str,
    text: str,
    tools_url: str,
    key: str,
    before: Callable[[], Awaitable[None]],
    program: Program,
) -> AsyncIterator[str]:
    """Lets the program work with the tools at the address, and nothing else. `before`
    is called each time before the text is sent, and can refuse it.

    Yields what it has written so far. Each new passage starts from the beginning.
    Raises ``NotReady`` or ``ValueError``.
    """
    with tempfile.TemporaryDirectory(prefix="arciva-agent-") as name_:
        folder = Path(name_)
        if _is_codex(program):
            arguments = _codex_work(tools_url, instructions)
            read = _codex_text
        else:
            arguments = _claude_work(folder, instructions, tools_url)
            read = _claude_text
        for attempt in (1, 2):
            await before()
            started, written = False, ""
            commentary = False
            limit: dict[str, Any] | None = None
            process = await _start(
                user_id,
                arguments,
                folder,
                {KEY_VARIABLE: key, **CHAT_ENVIRONMENT},
                program=program,
            )
            try:
                assert process.stdin and process.stdout
                process.stdin.write(text.encode())
                process.stdin.close()
                async for line in process.stdout:
                    for message in _messages(line):
                        started = True
                        _note_usage(message, program)
                        limit = _claude_limit(message) or limit
                        if (new := read(message, written, limit)) is not None:
                            written = new
                            if program == "codex":
                                commentary = (
                                    message["item"].get("phase") == "commentary"
                                )
                            yield written
                status = await process.wait()
                # Codex can announce a change before a tool runs. A crash or an
                # interrupted turn must not leave that announcement as its result.
                if program == "codex":
                    if not status and written.strip() and not commentary:
                        return
                elif not status or written:
                    return
            finally:
                await _end(process)
            # CLI diagnostics can include private prompts or credentials.
            logger.warning(
                "%s ended without an answer (exit %s)",
                name(program),
                process.returncode,
            )
            # Several of them at once sometimes disturb each other while they start.
            if started or attempt == 2:
                raise ValueError(f"{name(program)} ended without an answer")


def _note_usage(message: dict[str, Any], program: Program) -> None:
    """For the log: what a request takes from the plan of the user."""
    if message.get("type") not in ("result", "turn.completed"):
        return
    usage = message.get("usage") or {}
    cached = usage.get("cache_read_input_tokens", usage.get("cached_input_tokens", 0))
    logger.info(
        "%s: rounds=%s input=%s written=%s cached=%s output=%s value=%s",
        name(program),
        message.get("num_turns"),
        usage.get("input_tokens"),
        usage.get("cache_creation_input_tokens"),
        cached,
        usage.get("output_tokens"),
        message.get("total_cost_usd"),
    )


def _claude_work(folder: Path, instructions: str, tools_url: str) -> list[str]:
    server = {
        "type": "http",
        "url": tools_url,
        # The program fills in the key, so it is in no file and no list of processes.
        "headers": {"Authorization": f"Bearer ${{{KEY_VARIABLE}}}"},
    }
    config = folder / "tools.json"
    config.write_text(json.dumps({"mcpServers": {"arciva": server}}), encoding="utf-8")
    return [
        *("--print", "--output-format", "stream-json", "--verbose"),
        *("--include-partial-messages", "--no-session-persistence"),
        *("--tools", "", "--strict-mcp-config", "--setting-sources", ""),
        *("--mcp-config", str(config)),
        *("--allowedTools", "mcp__arciva__*", "--permission-mode", "dontAsk"),
        *("--model", get_settings().claude_chat_model, "--effort", "low"),
        *("--system-prompt", instructions),
    ]


def _claude_text(
    message: dict[str, Any], written: str, limit: dict[str, Any] | None = None
) -> str | None:
    if message.get("type") == "result":
        if message.get("is_error"):
            text = str(message.get("result") or "")
            _refuse(text, "claude", message.get("api_error_status"), limit)
        return str(message.get("result") or written)
    event = message.get("event") or {}
    if event.get("type") == "content_block_start":
        kind = (event.get("content_block") or {}).get("type")
        return "" if kind == "text" else None
    if event.get("type") == "content_block_delta":
        delta = event.get("delta") or {}
        if delta.get("type") == "text_delta":
            return written + str(delta.get("text") or "")
    return None


def _codex_arguments(instructions: str) -> list[str]:
    """The read-only sandbox alone still offers web search."""
    return [
        *("exec", "--json", "--ephemeral", "--skip-git-repo-check"),
        *("--ignore-user-config", "--ignore-rules", "--sandbox", "read-only"),
        *(part for tool in CODEX_TOOLS for part in ("--disable", tool)),
        *("-c", "model_reasoning_effort=low", "-c", "approval_policy=never"),
        *("-c", 'web_search="disabled"'),
        # Only Arciva's fixed instructions belong here. Requests, photo details
        # and earlier messages stay on stdin, out of the list of processes.
        *("-c", f"developer_instructions={json.dumps(instructions)}"),
    ]


def _codex_work(tools_url: str, instructions: str) -> list[str]:
    server = {
        "url": tools_url,
        "bearer_token_env_var": KEY_VARIABLE,
        # The server asks the user where it is necessary.
        "default_tools_approval_mode": "approve",
        "required": True,
        "tool_timeout_sec": _TOOL_SECONDS,
    }
    arguments = [
        *_codex_arguments(instructions),
        *(
            part
            for key, value in server.items()
            for part in ("-c", f"mcp_servers.arciva.{key}={json.dumps(value)}")
        ),
    ]
    if model := get_settings().codex_model:
        arguments += ["--model", model]
    return [*arguments, "-"]


def _codex_text(
    message: dict[str, Any], _written: str, _limit: None = None
) -> str | None:
    if message.get("type") == "turn.failed":
        _refuse(str((message.get("error") or {}).get("message") or ""), "codex")
    item = message.get("item") or {}
    if item.get("type") == "agent_message":
        return str(item.get("text") or "")
    return None


def program_key(user_id: UUID) -> str:
    return f"ai_program:{user_id}"


async def lock_choice(db: AsyncSession, user_id: UUID) -> None:
    """Serialize activation and program changes, even from different devices."""
    if db.get_bind().dialect.name == "sqlite":
        # SQLite ignores FOR UPDATE. Acquire its writer lock before reading.
        setting = models.AppSetting
        await db.execute(
            update(setting)
            .where(setting.key == program_key(user_id))
            .values(value=setting.value)
        )
    else:
        await db.scalar(
            select(models.User.id).where(models.User.id == user_id).with_for_update()
        )


async def selected(db: AsyncSession, user_id: UUID) -> Program:
    return await get_app_setting(db, program_key(user_id), get_settings().ai_program)


async def select_program(db: AsyncSession, user_id: UUID, program: Program) -> None:
    await set_app_setting(db, program_key(user_id), program)
