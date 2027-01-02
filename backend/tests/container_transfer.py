"""Run inside the disposable API container. The host supplies a synthetic secret on stdin."""

import json
import os
import secrets
import sys
import time
from http.client import HTTPConnection
from uuid import uuid4

from khp.config import ORIGIN
from khp.core import COOKIE

headers = {"Host": ORIGIN.split("//")[1], "Origin": ORIGIN}


def call(method, route, body=None, status=200, extra=None):
    connection = HTTPConnection("127.0.0.1", 8000, timeout=20)
    options = {**headers, "X-Request-ID": str(uuid4()), **(extra or {})}
    if isinstance(body, dict):
        body = json.dumps(body)
        options["Content-Type"] = "application/json"
    try:
        connection.request(method, "/api/v1/" + route, body=body, headers=options)
        response = connection.getresponse()
        raw = response.read()
        assert response.status == status, (method, route, response.status)
        cookie = response.getheader("set-cookie")
        if cookie:
            assert cookie.startswith(COOKIE + "=")
            headers["Cookie"] = cookie.split(";")[0]
        if status in (206, 204):
            return raw
        if status == 401:
            return None
        data = json.loads(raw)["data"]
        if isinstance(data, dict) and "csrf_token" in data:
            headers["X-CSRF-Token"] = data["csrf_token"]
        return data
    finally:
        connection.close()


def transfer(space, name, content):
    info = call(
        "POST",
        "uploads",
        {"purpose": "file", "name": name, "length": len(content), "space_id": space},
        201,
    )
    path = "uploads/" + info["id"]
    call(
        "PATCH",
        path + "/content",
        content,
        204,
        {
            "Tus-Resumable": "1.0.0",
            "Upload-Offset": "0",
            "Content-Type": "application/offset+octet-stream",
        },
    )
    state = call("GET", path)
    assert state["offset"] == len(content)
    call("POST", path + "/complete", {"base_version": state["version"]}, 202)
    for _ in range(50):
        time.sleep(1)
        result = call("GET", path)
        if result["state"] in ("published", "failed"):
            return result
    raise AssertionError("Verification did not settle")


def search_and_recover():
    status = call("GET", "admin/status")
    assert status["wal"] == "archived" and status["last_wal"], status["wal"]
    assert status["backup"] == "unknown" and status["last_snapshot"] is None
    print("WAL archived independently of a logical backup, confirmed through Admin status")
    root = next(x for x in call("GET", "projects?purpose=create") if x["id"] is None)
    review = call(
        "POST",
        "project-reviews",
        {
            "kind": "create",
            "name": "Synthetic project",
            "parent_id": None,
            "base_version": root["base_version"],
        },
    )
    project = call(
        "POST",
        "project-reviews/" + review["review_id"] + "/confirm",
        {"base_version": review["base_version"]},
        201,
    )
    task = call(
        "POST",
        "spaces/" + project["space_id"] + "/tasks",
        {"title": "quiet room", "owner_id": None},
        201,
    )
    request = {"kind": "task", "target_id": task["id"], "instance_id": str(uuid4())}
    key = call("POST", "me/device-journal", request)
    assert key == call("POST", "me/device-journal", {**request, "wrapped": key["wrapped"]})
    caps = call("GET", "ai/capabilities")
    assert caps["semantic"] == "task_titles"
    assert (
        call("POST", "ai/ask", {"question": "quiet room", "panel_id": caps["panel_id"]})["kind"]
        == "fact"
    )
    for _ in range(28):
        result = call("POST", "ai/ask", {"question": "studio", "panel_id": caps["panel_id"]})
        if result["kind"] == "sources":
            assert [x["task_id"] for x in result["citations"]] == [task["id"]]
            print(
                "Private API, wrapped journal, PostgreSQL, encoder child and TLS vector retrieval passed"
            )
            return
        time.sleep(2)
    status = call("GET", "admin/status")
    raise AssertionError(
        ("No verified search result", status["compute"], status["inference_capacity"])
    )


def main():
    assert call("GET", "session")["state"] == "anonymous"
    call(
        "POST", "session/login", {"username": "lab.operator", "password": sys.stdin.read().strip()}
    )
    call("POST", "session/initial-password", {"new_password": secrets.token_urlsafe(30)})
    space = call("GET", "bootstrap")["general_space_id"]
    if os.getenv("KHP_BGE_PROFILE"):
        search_and_recover()
    clean = transfer(space, "synthetic.txt", b"Ordinary synthetic attachment")
    assert clean["state"] == "published"
    route = f"files/{clean['file_id']}/versions/{clean['version_id']}/content"
    assert call("GET", route, status=206, extra={"Range": "bytes=0-7"}) == b"Ordinary"
    marked = transfer(space, "blocked.txt", b"KHP3 synthetic blocked attachment")
    assert (
        marked["state"] == "failed" and marked["failure"] == "quarantined" and not marked["file_id"]
    )
    call("POST", "session/logout")
    call("GET", route, status=401)
    print(
        "API and worker completed a private upload, authorized range, quarantine and session revocation"
    )


if __name__ == "__main__":
    main()
