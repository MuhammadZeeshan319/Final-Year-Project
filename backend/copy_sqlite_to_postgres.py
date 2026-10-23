"""
One-off: copy accounts and saved progress from the old SQLite file (backend/data/edupath.db) into PostgreSQL.
The SQLite file is only read, never changed. Run after setup_postgres.sql, with DATABASE_URL in backend/.env:
    python backend/copy_sqlite_to_postgres.py
Refuses to run if the PostgreSQL tables already hold users (so it can't create duplicates).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import config  # noqa: E402,F401
import db as DB  # noqa: E402
from sqlalchemy import create_engine, func, inspect, select, text  # noqa: E402

SQLITE = DB.DATA_DIR / "edupath.db"

if DB.engine.dialect.name != "postgresql":
    sys.exit("DATABASE_URL does not point to PostgreSQL - set it in backend/.env first.")
if not SQLITE.exists():
    sys.exit(f"No SQLite database at {SQLITE} - nothing to copy.")

src = create_engine(f"sqlite:///{SQLITE.as_posix()}")
DB.init_db()  # PostgreSQL tables
old_tables = set(inspect(src).get_table_names())
old_cols = {r[1] for r in src.connect().execute(text("PRAGMA table_info(users)"))}

with DB.engine.begin() as dst:
    if dst.scalar(select(func.count()).select_from(DB.User.__table__)):
        sys.exit("PostgreSQL already has users - not copying.")
    with src.connect() as s:
        for table in DB.Base.metadata.sorted_tables:  # parents (users) before children
            if table.name not in old_tables:
                continue
            cols = [c.name for c in table.columns if table.name != "users" or c.name in old_cols]
            rows = [dict(r._mapping) for r in s.execute(select(*[table.c[c] for c in cols]))]
            if rows:
                dst.execute(table.insert(), rows)
            print(f"{table.name}: {len(rows)} rows")
        # keep the id counters ahead of the copied ids
        for table in DB.Base.metadata.sorted_tables:
            if "id" in table.c:
                dst.execute(text(f"SELECT setval(pg_get_serial_sequence('{table.name}', 'id'), "
                                 f"COALESCE((SELECT MAX(id) FROM {table.name}), 0) + 1, false)"))
print("Done. Accounts that were never verified get a code the next time they log in.")
