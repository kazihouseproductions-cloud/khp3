from alembic import context
from sqlalchemy import create_engine, pool

from khp.config import database_url

engine = create_engine(database_url("MIGRATION"), poolclass=pool.NullPool, hide_parameters=True)
with engine.connect() as conn:
    context.configure(connection=conn, transactional_ddl=True)
    with context.begin_transaction():
        conn.exec_driver_sql("SELECT pg_advisory_xact_lock(706313)")
        context.run_migrations()
