"""Short-lived contributor for verifying the synthetic preview, never an existing account."""

import asyncio
import base64
import json
import sys
from uuid import UUID, uuid4

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from sqlalchemy.ext.asyncio import create_async_engine

from khp.config import database_url
from khp.core import DB
from khp.security import invalidate, register, temporary


async def begin(db, key):
    info = await db.one("""SELECT w.id FROM org.workspaces w JOIN auth.installation i ON i.workspace_id=w.id
        JOIN auth.accounts a ON a.person_id=i.first_person JOIN auth.usernames u ON u.account_id=a.id
        WHERE a.protected AND u.name_key='preview.admin' AND u.retired_at IS NULL
        AND (SELECT count(*) FROM auth.accounts)=1 FOR UPDATE OF w""")
    person = uuid4()
    await db.scope(info["id"], person)
    role = await db.one("""SELECT id FROM org.roles WHERE key='contributor'
        AND NOT (all_projects OR manage OR approve OR supervise OR share OR attendance)""")
    username = "stage.check." + person.hex[:12]
    account = await register(db, person, username, "Portal verification", role["id"], False)
    secret, _ = await temporary(db, account, person)
    await db.run(
        "UPDATE auth.credentials SET expires_at=now()+interval '10 minutes' WHERE account_id=:a AND temporary",
        a=account,
    )
    await db.audit(
        "stageVerification",
        "committed",
        w=info["id"],
        target=person,
        reason="Isolated staging release check",
    )
    public = serialization.load_der_public_key(base64.b64decode(key, validate=True))
    if not isinstance(public, rsa.RSAPublicKey) or public.key_size < 2048:
        raise ValueError("recipient")
    data = json.dumps([username, secret]).encode()
    sealed = public.encrypt(
        data,
        padding.OAEP(
            mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=b"KHP3-staging"
        ),
    )
    return str(account), base64.b64encode(sealed).decode()


async def finish(db, account):
    w = (await db.one("SELECT id FROM org.workspaces"))["id"]
    row = await db.one(
        """SELECT a.person_id FROM auth.accounts a JOIN auth.usernames u ON u.account_id=a.id
        JOIN ops.audit_log l ON l.target=a.person_id AND l.action='stageVerification' AND l.workspace_id=:w
        WHERE a.id=:a AND NOT a.protected AND u.name_key='stage.check.'||left(replace(a.person_id::text,'-',''),12)
        FOR UPDATE OF a""",
        w=w,
        a=account,
    )
    person = row["person_id"]
    await db.scope(w, person)
    await invalidate(db, account, True)
    await db.run("UPDATE auth.accounts SET suspended=true WHERE id=:a AND NOT protected", a=account)
    await db.run("UPDATE org.memberships SET active=false WHERE person_id=:p", p=person)
    await db.audit(
        "stageVerificationEnd",
        "committed",
        w=w,
        target=person,
        reason="End of staging release check",
    )
    return "closed"


async def main():
    engine = create_async_engine(database_url("MIGRATION"), hide_parameters=True)
    try:
        async with engine.begin() as conn:
            if sys.argv[1] == "start":
                result = await begin(DB(conn), sys.argv[2])
            elif sys.argv[1] == "finish":
                result = await finish(DB(conn), UUID(sys.argv[2]))
            else:
                raise ValueError("operation")
        print(json.dumps(result))
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
