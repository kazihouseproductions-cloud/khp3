import http.client
import json
import secrets
import subprocess
import sys
import time
import uuid
from http.cookies import SimpleCookie
from pathlib import Path

from private_preview import DOCKER, ORIGIN


class Preview:
    def __init__(self, folder):
        self.cookie = ""
        self.csrf = ""
        self.folder = folder
        mapping = (
            subprocess.check_output(
                [*DOCKER, "-f", str(folder / "compose.json"), "port", "edge", "8080"]
            )
            .decode()
            .strip()
        )
        if mapping != "127.0.0.1:4385":
            raise RuntimeError("Port not owned by preview")

    def call(self, path, body=None):
        conn = http.client.HTTPConnection("127.0.0.1", 4385, timeout=110)
        headers = {
            "Host": "localhost:4385",
            "Origin": ORIGIN,
            "Cookie": self.cookie,
            "Content-Type": "application/json",
            "X-CSRF-Token": self.csrf,
            "X-Request-ID": str(uuid.uuid4()),
        }
        try:
            conn.request(
                "GET" if body is None else "POST",
                "/api/v1/" + path,
                None if body is None else json.dumps(body).encode(),
                headers,
            )
            response = conn.getresponse()
            data = json.loads(response.read())
            if response.status not in (200, 201):
                raise RuntimeError((path, response.status, data.get("code", "failed")))
            raw = response.getheader("Set-Cookie")
            if raw:
                self.cookie = SimpleCookie(raw).output(header="", attrs=[]).strip()
            result = data["data"]
            if isinstance(result, dict) and "csrf_token" in result:
                self.csrf = result["csrf_token"]
            return result
        finally:
            conn.close()

    def login(self, first=False):
        self.call("session")
        loginfile = self.folder / "login.txt"
        previous = (
            (self.folder / "initial").read_text().strip()
            if first
            else loginfile.read_text().splitlines()[-1]
        )
        self.call("session/login", {"username": "preview.admin", "password": previous})
        if first:
            password = "Sky.7!" + secrets.token_urlsafe(21)
            self.call("session/initial-password", {"new_password": password})
            with loginfile.open("x", encoding="utf-8") as file:
                file.write(ORIGIN + "/#/MyTasks\npreview.admin\n" + password + "\n")
        print("Preview sign-in verified", flush=True)

    def seed(self):
        location = next(p for p in self.call("projects?purpose=create") if p["id"] is None)
        review = self.call(
            "project-reviews",
            {
                "kind": "create",
                "name": "Cloud Parade",
                "parent_id": None,
                "base_version": location["base_version"],
            },
        )
        values = {"base_version": review["base_version"]}
        if review["requires_password"]:
            values["current_password"] = (self.folder / "login.txt").read_text().splitlines()[-1]
        project = self.call("project-reviews/" + review["review_id"] + "/confirm", values)
        person = self.call("session")["person_id"]
        for name in [
            "Animate the rainstorm in the forest",
            "Record the voice of the little cloud",
            "Paint a sunrise over the lake",
        ]:
            self.call(
                "spaces/" + project["space_id"] + "/tasks", {"title": name, "owner_id": person}
            )
        print("Created one fictional project and three tasks", flush=True)

    def ask(self, provider):
        caps = self.call("ai/capabilities")
        print("Models", caps["chat_models"], caps["semantic"], flush=True)
        before = time.monotonic()
        try:
            if provider == "search":
                reply = self.call(
                    "ai/ask",
                    {"panel_id": caps["panel_id"], "question": "Which scene needs precipitation?"},
                )
                print("Search", reply["kind"], [x["title"] for x in reply["citations"]], flush=True)
            else:
                reply = self.call(
                    "ai/chat",
                    {
                        "panel_id": caps["panel_id"],
                        "provider": provider,
                        "external_consent": provider == "openai",
                        "prompt": "Give just one creative three-word title for a fictional cartoon about an adventurous cloud.",
                    },
                )
                assert reply["provider"] == provider
                print(
                    provider,
                    round(time.monotonic() - before, 2),
                    "seconds",
                    reply["answer"][:110].encode("ascii", "replace").decode(),
                    flush=True,
                )
        finally:
            self.call("ai/ask", {"panel_id": caps["panel_id"], "action": "close"})


if __name__ == "__main__":
    client = Preview(Path(sys.argv[1]).resolve())
    actions = sys.argv[2:]
    client.login("first" in actions)
    try:
        for action in actions:
            if action == "seed":
                client.seed()
            elif action in {"openai", "qwen", "search"}:
                client.ask(action)
    finally:
        client.call("session/logout", {})
