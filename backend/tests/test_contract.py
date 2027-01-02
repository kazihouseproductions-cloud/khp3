from catalog import CATALOGS, COVERAGE, catalog, report
from khp.generate import ROOT, generate, schema


def test_openapi_component_names():
    contract = {
        "components": {
            "schemas": {
                "Note-Output": {"type": "string"},
                "Result": {"$ref": "#/components/schemas/Note-Output"},
            }
        },
        "paths": {},
    }
    output = generate(contract)
    assert "type Note_Output = string" in output and "type Result = Note_Output" in output
    assert "Note-Output" not in output


def test_reserved_path_names():
    output = generate(schema())
    for name in ("case", "export"):
        assert f"path_{name}: string" in output
        assert f"encodeURIComponent(path_{name})" in output


def test_contract():
    public = schema()
    expected = {name for group in CATALOGS for name in catalog(COVERAGE.parent / f"API-{group}.md")}
    actual = {op["operationId"] for route in public["paths"].values() for op in route.values()}
    assert actual == expected
    assert COVERAGE.read_text(encoding="utf8") == report(public)
    assert (ROOT / "portal" / "connected" / "generated.ts").read_text(encoding="utf8") == generate(
        public
    )


def test_paged_operations():
    import json

    pages = json.loads(generate(schema()).split("new Set<string>(")[1].split(")")[0])
    assert {
        "listDelegations",
        "listProjects",
        "getProjectPeople",
        "searchPortal",
        "searchReaderEvidence",
        "listMessages",
    } <= set(pages)
    assert not {
        "getTaskOptions",
        "getCashbook",
        "getMyAttendance",
        "getChanges",
        "listRoles",
    } & set(pages)
