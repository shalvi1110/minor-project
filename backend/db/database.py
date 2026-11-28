"""PostgreSQL / PostGIS connection and schema initialization."""

import os
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import psycopg2
from dotenv import load_dotenv
from psycopg2.extras import RealDictCursor

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env")

DEFAULT_DATABASE_URL = "postgresql://heat:heat@localhost:5432/heatwatch"
SCHEMA_POSTGIS = Path(__file__).resolve().parent / "schema.sql"
SCHEMA_NOPOSTGIS = Path(__file__).resolve().parent / "schema_nopostgis.sql"


def get_database_url() -> str:
    return os.getenv("DATABASE_URL", DEFAULT_DATABASE_URL)


@contextmanager
def get_conn() -> Iterator[psycopg2.extensions.connection]:
    conn = psycopg2.connect(get_database_url(), cursor_factory=RealDictCursor, connect_timeout=2)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def has_postgis(conn: psycopg2.extensions.connection) -> bool:
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_available_extensions WHERE name = 'postgis';")
        return cur.fetchone() is not None


def is_postgis_enabled(conn: psycopg2.extensions.connection) -> bool:
    with conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_extension WHERE extname = 'postgis';")
        return cur.fetchone() is not None


def init_db() -> bool:
    """Initialize tables using PostGIS schema if available, else standard PostgreSQL."""
    with get_conn() as conn:
        use_postgis = has_postgis(conn)
        schema_path = SCHEMA_POSTGIS if use_postgis else SCHEMA_NOPOSTGIS
        sql = schema_path.read_text(encoding="utf-8")
        with conn.cursor() as cur:
            cur.execute(sql)
    return use_postgis
