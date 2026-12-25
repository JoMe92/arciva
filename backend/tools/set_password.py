"""Set a new password for an account, for somebody who has forgotten it.

Usage: python -m backend.tools.set_password me@example.com

Uses the database of the settings (environment or .env) and logs out all devices. In the
desktop application: arciva password --account me@example.com
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import sys

from sqlalchemy import delete, select

from backend.app import models
from backend.app.db import SessionLocal
from backend.app.security import hash_password
from backend.app.services import passwords


async def set_password(
    email: str, password: str, remove_second_factor: bool = False
) -> bool:
    """Returns whether there is such an account."""
    async with SessionLocal() as db:
        user = (
            await db.execute(
                select(models.User).where(models.User.email == email.strip().lower())
            )
        ).scalar_one_or_none()
        if not user:
            return False
        user.password_hash = await hash_password(password)
        if remove_second_factor:
            user.totp_secret = user.totp_enabled_at = user.recovery_codes = None
        await db.execute(
            delete(models.UserSession).where(models.UserSession.user_id == user.id)
        )
        await db.commit()
        return True


def ask(email: str, remove_second_factor: bool = False) -> int:
    """Asks for the new password in the terminal."""
    password = getpass.getpass("New password: ")
    if problem := passwords.problem(password, email):
        print(problem, file=sys.stderr)
        return 1
    if password != getpass.getpass("Again: "):
        print("The passwords differ.", file=sys.stderr)
        return 1
    if not asyncio.run(set_password(email, password, remove_second_factor)):
        print("There is no account with this email address.", file=sys.stderr)
        return 1
    print("The password is changed. All devices are logged out.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("email")
    parser.add_argument(
        "--remove-second-factor",
        action="store_true",
        help="for somebody who lost the phone and the recovery codes",
    )
    options = parser.parse_args()
    return ask(options.email, options.remove_second_factor)


if __name__ == "__main__":
    sys.exit(main())
