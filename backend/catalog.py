"""Check public registration against the five agreed operation catalogs."""

import re
from pathlib import Path

from khp.generate import ROOT, Schema, schema

COVERAGE = ROOT / "docs" / "backend" / "API-COVERAGE.md"
CATALOGS = ("ACCESS", "WORK", "STUDIO", "OFFICE", "FILES")
PRIVATE = {"collectorJobs", "collectorSync"}


def catalog(path: Path) -> dict[str, tuple[str, str]]:
    return {
        op: (method, "/api/v1" + url)
        for op, method, url in re.findall(
            r"\| `(\w+)` \| `([A-Z]+) (/[^\s`]+)`", path.read_text(encoding="utf8")
        )
        if method != "WS" and op not in PRIVATE
    }


def report(public: Schema) -> str:
    contracts = {key: catalog(COVERAGE.parent / f"API-{key}.md") for key in CATALOGS}
    methods = {name: route for group in contracts.values() for name, route in group.items()}
    if len(methods) != sum(map(len, contracts.values())):
        raise ValueError("Duplicate operation across catalogs")
    registered = set()
    for path, routes in public["paths"].items():
        for verb, op in routes.items():
            name = op["operationId"]
            if name in registered or methods.get(name) != (verb.upper(), path):
                raise ValueError(f"Unexpected route for {name}")
            registered.add(name)
    lines = [
        "# Registered browser operations",
        "",
        f"FastAPI registers **{len(registered)} of {len(methods)}** cataloged browser HTTP operations. **{len(methods) - len(registered)}** have no public handler.",
        "This report compares operation ID, method and path. A registered route may support only some fields, actions or screens. See [tested behavior and limitations](IMPLEMENTATION-STATUS.md).",
        "",
        "The WebSocket, private health probes and two private collector endpoints are outside this count. The collector is absent from the public schema.",
        "",
        "| API catalog | Registered | Planned | Remaining |",
        "| --- | ---: | ---: | ---: |",
    ]
    groups = []
    for key, entries in contracts.items():
        count = len(registered.intersection(entries))
        lines.append(
            f"| [{key}](API-{key}.md) | {count} | {len(entries)} | {len(entries) - count} |"
        )
        groups.extend(
            [
                "",
                f"## {key}",
                "",
                "| Operation | Browser route | Registration |",
                "| --- | --- | --- |",
            ]
        )
        for op, (method, path) in entries.items():
            state = "Registered" if op in registered else "Pending"
            groups.append(f"| `{op}` | `{method} {path}` | {state} |")
    return "\n".join(
        [
            *lines,
            "",
            "Regenerate from the backend directory with `python catalog.py` after updating the catalogs or public schema.",
            *groups,
            "",
        ]
    )


if __name__ == "__main__":
    COVERAGE.write_text(report(schema()), encoding="utf8")
