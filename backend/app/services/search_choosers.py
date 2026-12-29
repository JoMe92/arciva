"""Who reads the candidates of a search by meaning, and decides which photos fit."""

from __future__ import annotations

from typing import Any, Protocol
from uuid import UUID

from ..deps import get_settings
from . import assistants, text_service
from .search_settings import SearchSettings

PROGRAM_TIMEOUT_SECONDS = 60
SERVICE_TIMEOUT_SECONDS = 20


class Chooser(Protocol):
    @property
    def name(self) -> str:
        """For the log."""

    async def ask(
        self, *, instructions: str, text: str, schema: dict[str, Any]
    ) -> dict[str, Any]:
        """An answer in the form of the schema."""


class ProgramChooser:
    """Claude Code or Codex, with the plan of the user."""

    def __init__(self, user_id: UUID, program: assistants.Program) -> None:
        self._user_id = user_id
        self._program = program
        self.name = assistants.name(program)

    async def ask(
        self, *, instructions: str, text: str, schema: dict[str, Any]
    ) -> dict[str, Any]:
        settings = get_settings()
        codex = self._program == "codex"
        return await assistants.ask(
            self._user_id,
            instructions=instructions,
            text=text,
            schema=schema,
            timeout=PROGRAM_TIMEOUT_SECONDS,
            program=self._program,
            model=(
                settings.codex_search_model if codex else settings.claude_search_model
            ),
        )


class ServiceChooser:
    """The text service, which is paid for each question."""

    def __init__(self, key: str) -> None:
        self._key = key
        self.name = text_service.name()

    async def ask(
        self, *, instructions: str, text: str, schema: dict[str, Any]
    ) -> dict[str, Any]:
        return await text_service.ask(
            key=self._key,
            instructions=instructions,
            text=text,
            schema=schema,
            timeout=SERVICE_TIMEOUT_SECONDS,
        )


def chooser_of(user_id: UUID, settings: SearchSettings) -> Chooser:
    if settings.chosen == "service" and settings.key:
        return ServiceChooser(settings.key)
    program = settings.chosen if settings.chosen != "service" else None
    return ProgramChooser(
        user_id, program or settings.program or get_settings().ai_program
    )


def substitute_of(user_id: UUID, program: assistants.Program | None) -> Chooser:
    """Answers if the service fails. Never the other way round, as that costs money."""
    return ProgramChooser(user_id, program or get_settings().ai_program)
