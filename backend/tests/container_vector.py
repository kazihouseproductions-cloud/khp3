"""Run only in the temporary vector rehearsal client, with no database connection."""

import sys
import time
from dataclasses import replace
from pathlib import Path
from uuid import uuid4

from pydantic import SecretStr

from khp.vectors import COLLECTIONS, Collection, PrivateHTTP, Reference, VectorError


def run():
    ca = Path("/run/secrets/vector_ca")
    ops = PrivateHTTP(SecretStr(sys.stdin.read().strip()), ca)
    for _ in range(35):
        try:
            ops.call("GET", "/collections", {})
            break
        except OSError:
            time.sleep(1)
    else:
        raise RuntimeError("Vector TLS service unreachable")
    for name in COLLECTIONS.values():
        ops.call(
            "PUT",
            "/collections/" + name,
            {"vectors": {"size": 384, "distance": "Cosine"}, "shard_number": 1},
        )
    w, generation = uuid4(), uuid4()
    a, b = uuid4(), uuid4()
    x = [1.0] + [0.0] * 383
    y = [0.0, 1.0] + [0.0] * 382
    work = Collection.mounted("project", w, generation)
    private = Collection.mounted("preference", w, generation, a)
    other = Collection.mounted("preference", w, generation, b)

    def source(scope, purpose="project"):
        return Reference(
            workspace=w,
            generation=generation,
            purpose=purpose,
            scope=scope,
            source=uuid4(),
            revision=1,
        )

    left, right = source(a), source(b)
    later = left.model_copy(update={"revision": 2})
    own, peer = source(a, "preference"), source(b, "preference")
    work.upsert(left, y)
    work.upsert(right, x)
    work.upsert(later, x)
    private.upsert(own, y)
    other.upsert(peer, x)
    assert work.query(x, [left]) == [left]
    assert work.query(x, [right, left]) == [right, left]
    assert private.query(x, [own]) == [own]
    assert other.query(x, [peer]) == [peer]
    for wrong in [right.model_copy(update={"generation": uuid4()}), peer, left]:
        try:
            private.query(x, [wrong])
        except ValueError:
            continue
        raise AssertionError("Wrong scope accepted")
    for wrong in (work.reader, private.writer, PrivateHTTP(SecretStr("not-a-valid-test-key"), ca)):
        try:
            replace(work, writer=wrong).upsert(right, y)
        except VectorError as exc:
            assert exc.status in (401, 403)
        else:
            raise AssertionError("Write was not restricted")
    try:
        replace(private, reader=work.reader).query(x, [own])
    except VectorError as exc:
        assert exc.status in (401, 403)
    else:
        raise AssertionError("Cross-collection read permitted")
    work.remove(left)
    private.remove(own)
    assert not work.query(x, [left]) and not private.query(x, [own])
    assert work.query(x, [later]) == [later] and other.query(x, [peer]) == [peer]
    print("Qdrant TLS, restricted collection credentials, scope, revision and removal passed")


if __name__ == "__main__":
    run()
