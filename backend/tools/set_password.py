"""Set a new password for an account, for somebody who has forgotten it.

Usage: python -m backend.tools.set_password me@example.com

Uses the database of the settings (environment or .env) and logs out all devices.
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

MIN_LENGTH = 8


async def set_password(email: str, password: str) -> bool:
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
        await db.execute(
            delete(models.UserSession).where(models.UserSession.user_id == user.id)
        )
        await db.commit()
        return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("email")
    email = parser.parse_args().email
    password = getpass.getpass("New password: ")
    if len(password) < MIN_LENGTH:
        print(f"Use at least {MIN_LENGTH} characters.", file=sys.stderr)
        return 1
    if password != getpass.getpass("Again: "):
        print("The passwords differ.", file=sys.stderr)
        return 1
    if not asyncio.run(set_password(email, password)):
        print("There is no account with this email address.", file=sys.stderr)
        return 1
    print("The password is changed. All devices are logged out.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
