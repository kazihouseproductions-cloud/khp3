"""Private worker transport. A vector match is only a candidate for a fresh source read."""

import json
import math
import ssl
from dataclasses import dataclass
from http.client import HTTPSConnection
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid5

from pydantic import Field, SecretStr, TypeAdapter

from .core import Context, Model, require
from .policy import load_policy

Purpose = Literal["project", "preference"]
COLLECTIONS: dict[Purpose, str] = {
    "project": "khp3_project_sources_bge_en_1",
    "preference": "khp3_personal_preferences_bge_en_1",
}
DIMENSION = 384
SECRETS = Path("/run/secrets")


class Reference(Model):
    workspace: UUID
    generation: UUID
    purpose: Purpose
    scope: UUID  # project or preference owner
    source: UUID
    revision: int = Field(ge=1)
    ordinal: int = Field(default=0, ge=0, le=10000)

    @property
    def id(self) -> UUID:
        return uuid5(self.generation, self.model_dump_json())


async def authorize(ctx: Context, generation: UUID, refs: list[Reference]) -> list[Reference]:
    """Check both before query and after ranking. Never expose references to the browser."""
    require(len(refs) <= 128, 422, "too_many_candidates")
    eligible = [
        r for r in refs if r.workspace == ctx.w and r.generation == generation and r.ordinal == 0
    ]
    tasks = [r.source for r in eligible if r.purpose == "project"]
    preferences = [
        r.source for r in eligible if r.purpose == "preference" and r.scope == ctx.person
    ]
    allowed = set()
    if tasks:
        await load_policy(ctx)
        for row in await ctx.db.all(
            """SELECT id,project_id,version FROM work.tasks WHERE project_id IS NOT NULL
            AND recycled_at IS NULL AND id=ANY(CAST(:ids AS uuid[]))""",
            ids=tasks,
        ):
            allowed.add(("project", row["project_id"], row["id"], row["version"]))
    if preferences:
        for row in await ctx.db.all(
            """SELECT id,version FROM ai.response_preferences WHERE person_id=org.actor()
          AND forgotten_at IS NULL AND enabled AND id=ANY(CAST(:ids AS uuid[]))""",
            ids=preferences,
        ):
            allowed.add(("preference", ctx.person, row["id"], row["version"]))
    return [r for r in eligible if (r.purpose, r.scope, r.source, r.revision) in allowed]


def normalized(values: list[float]) -> list[float]:
    if len(values) != DIMENSION or any(
        type(x) is not float or not math.isfinite(x) for x in values
    ):
        raise ValueError("Expected a finite 384-dimensional vector")
    if abs(math.hypot(*values) - 1) > 0.0001:
        raise ValueError("Expected a normalized vector")
    return values


class Payload(Model):
    workspace: UUID
    generation: UUID
    scope: UUID
    revision: int


class Candidate(Model):
    id: UUID
    payload: Payload
    score: float


def payload(ref: Reference) -> Payload:
    return Payload(
        workspace=ref.workspace, generation=ref.generation, scope=ref.scope, revision=ref.revision
    )


class VectorError(Exception):
    def __init__(self, status: int):
        super().__init__("Vector service unavailable")
        self.status = status


class PrivateHTTP:
    def __init__(self, token: SecretStr, ca: Path):
        if not token.get_secret_value().strip():
            raise ValueError("Missing vector credential")
        self.token = token
        self.context = ssl.create_default_context(cafile=str(ca))
        self.context.minimum_version = ssl.TLSVersion.TLSv1_2

    def call(self, method: str, path: str, body: object) -> object:
        conn = HTTPSConnection("vectors", 6333, timeout=6, context=self.context)
        try:
            conn.request(
                method,
                path,
                json.dumps(body, allow_nan=False).encode(),
                headers={
                    "Content-Type": "application/json",
                    "api-key": self.token.get_secret_value(),
                },
            )
            response = conn.getresponse()
            if response.status != 200:
                raise VectorError(response.status)
            data = response.read(65537)
            if len(data) > 65536:
                raise VectorError(502)
            result = json.loads(data)
            if not isinstance(result, dict) or result.get("status") != "ok":
                raise VectorError(502)
            return result["result"]
        finally:
            conn.close()


@dataclass(frozen=True)
class Collection:
    purpose: Purpose
    workspace: UUID
    generation: UUID
    reader: PrivateHTTP
    writer: PrivateHTTP
    owner: UUID | None = None

    def __post_init__(self) -> None:
        if self.purpose not in COLLECTIONS or (self.purpose == "preference") != (
            self.owner is not None
        ):
            raise ValueError("Preference search requires an owner")

    @classmethod
    def mounted(
        cls, purpose: Purpose, workspace: UUID, generation: UUID, owner: UUID | None = None
    ) -> "Collection":
        if purpose not in COLLECTIONS:
            raise ValueError("Unknown collection")

        def credential(role: str) -> PrivateHTTP:
            key = SecretStr((SECRETS / (purpose + "_" + role)).read_text().strip())
            return PrivateHTTP(key, SECRETS / "vector_ca")

        return cls(purpose, workspace, generation, credential("read"), credential("write"), owner)

    @property
    def path(self) -> str:
        return "/collections/" + COLLECTIONS[self.purpose] + "/points"

    def check(self, refs: list[Reference]) -> None:
        if len(refs) > 128 or any(
            r.purpose != self.purpose
            or r.workspace != self.workspace
            or r.generation != self.generation
            or (self.owner and self.owner != r.scope)
            for r in refs
        ):
            raise ValueError("Invalid vector scope")

    def upsert(self, ref: Reference, values: list[float]) -> None:
        self.check([ref])
        result = self.writer.call(
            "PUT",
            self.path + "?wait=true",
            {
                "points": [
                    {
                        "id": str(ref.id),
                        "vector": normalized(values),
                        "payload": payload(ref).model_dump(mode="json"),
                    }
                ]
            },
        )
        if not isinstance(result, dict) or result.get("status") != "completed":
            raise VectorError(503)

    def remove(self, ref: Reference) -> None:
        self.check([ref])
        result = self.writer.call(
            "POST", self.path + "/delete?wait=true", {"points": [str(ref.id)]}
        )
        if not isinstance(result, dict) or result.get("status") != "completed":
            raise VectorError(503)

    def query(self, values: list[float], eligible: list[Reference]) -> list[Reference]:
        if not eligible:
            return []
        self.check(eligible)
        pairs = {ref.id: ref for ref in eligible}
        # Keep each source bound to its scope and revision. No product of global allowlists.
        options = [
            {
                "must": [
                    {"has_id": [str(key)]},
                    {"key": "scope", "match": {"value": str(ref.scope)}},
                    {"key": "revision", "match": {"value": ref.revision}},
                ]
            }
            for key, ref in pairs.items()
        ]
        filters = {
            "must": [
                {"key": "workspace", "match": {"value": str(self.workspace)}},
                {"key": "generation", "match": {"value": str(self.generation)}},
            ],
            "should": options,
        }
        answer = self.reader.call(
            "POST",
            self.path + "/query",
            {
                "query": normalized(values),
                "limit": 20,
                "filter": filters,
                "with_payload": True,
                "with_vector": False,
            },
        )
        if (
            not isinstance(answer, dict)
            or not isinstance(answer.get("points"), list)
            or len(answer["points"]) > 20
        ):
            raise VectorError(502)
        raw = [{k: r[k] for k in ("id", "payload", "score")} for r in answer["points"]]
        found = TypeAdapter(list[Candidate]).validate_json(json.dumps(raw))
        output = []
        for hit in found:
            item = pairs.get(hit.id)
            if item and hit.payload == payload(item) and item not in output:
                output.append(item)
        return output
