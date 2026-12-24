"""Run once to switch this installation from demo to employee login."""

from getpass import getpass
from .app.core import accounts

if __name__ == "__main__":
    if accounts.enabled():
        raise SystemExit("Employee sign-in already enabled")
    employee = input("First administrator ID: ").strip()
    password = getpass("Password (12+ characters): ")
    if password != getpass("Confirm password: "):
        raise SystemExit("Passwords differ")
    accounts.create(employee, password, "Administrator", "", first=True)
    print("Employee sign-in enabled. Sign in as Administrator to add employees.")
