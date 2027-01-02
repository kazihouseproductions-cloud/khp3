import psycopg
from sqlalchemy.engine import URL

from khp.config import database_url


def test_postgres_isolated(database: URL) -> None:
    with psycopg.connect(database.render_as_string(hide_password=False)) as conn:
        assert conn.execute("select count(*) from auth.accounts").fetchone() == (0,)
    with psycopg.connect(
        database_url().set(drivername="postgresql").render_as_string(hide_password=False)
    ) as db:
        assert db.execute("select current_user").fetchone() == ("runtime",)
        assert db.execute("select count(*) from org.memberships").fetchone() == (0,)
