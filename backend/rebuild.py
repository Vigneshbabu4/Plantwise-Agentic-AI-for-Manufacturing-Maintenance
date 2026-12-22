"""Reconstruct only a missing source database from temporary copies."""

from pathlib import Path
import tempfile, shutil
import database
from utils.cleaning import clean


def rebuild():
    target = database.DB
    if target.exists():
        raise SystemExit("Existing database preserved.")
    with tempfile.TemporaryDirectory(dir=target.parent) as temp:
        stage = Path(temp)
        shutil.copytree(database.ROOT / "data/raw", stage / "data/raw")
        (stage / "data/processed").mkdir()
        original = database.ROOT
        try:
            database.ROOT = stage
            database.DB = stage / "manufacturing.db"
            database.prepare()
            if (
                database.read("select count(*) n from sensor_observations").n[0]
                != 527040
            ):
                raise ValueError("Unexpected sensor count")
            database.DB.rename(target)
        finally:
            database.ROOT, database.DB = original, target


if __name__ == "__main__":
    rebuild()
