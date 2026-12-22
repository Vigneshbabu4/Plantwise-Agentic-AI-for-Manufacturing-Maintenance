"""Initialise simulator roles without changing the existing .env."""

from pathlib import Path
import secrets
import os
from dotenv import load_dotenv

root = Path(__file__).resolve().parents[1]
load_dotenv(root / ".env")
path = root / "database/roles.env"
if not path.exists():
    with path.open("x", encoding="utf8") as f:
        for role in (
            "ADMINISTRATOR",
            "MAINTENANCE_MANAGER",
            "PRODUCTION_SUPERVISOR",
            "PROCUREMENT_REVIEWER",
        ):
            if not os.getenv("PW_" + role):
                print("PW_" + role + "=" + secrets.token_urlsafe(30), file=f)
print("Local review keys: database/roles.env. Keep this private.")
