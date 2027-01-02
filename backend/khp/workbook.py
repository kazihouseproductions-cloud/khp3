"""Small, fixed-layout XLSX comparison. All user labels are literal text, never formulas."""

from io import BytesIO
from typing import Literal
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

from .core import Context, Model, check_version, fingerprint
from .performance import Compare, Overview, comparison
from .reviews import Impact, Proposal


class Workbook(Compare, Proposal):
    format: Literal["xlsx"]


class Snapshot(Model):
    start: str
    end: str
    rows: list[Overview]


async def report(ctx: Context, request: Workbook) -> tuple[Snapshot, Impact]:
    check_version(ctx.workspace["policy"], request.base_version)
    rows = await comparison(ctx, request)
    snap = Snapshot(
        start=str(request.start or "First submission"),
        end=str(request.end or "Latest submission"),
        rows=rows,
    )
    return snap, Impact(
        title="Delivery comparison · " + str(len(rows)) + " people",
        effects=[
            snap.start + " – " + snap.end + " · Dhaka submission dates",
            ", ".join(x.display_name for x in rows),
            "Delivery averages, attempt counts and manual ratings. No task titles or private reasons.",
            "Available in this session for up to an hour or until midnight in Dhaka. Downloaded copies remain on this device.",
        ],
        requires_password=True,
        change_token=fingerprint(snap.model_dump(mode="json")).hex(),
    )


MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006/relationships"


def literal(value: str) -> str:
    return escape(
        "".join(
            c
            for c in value
            if c in "\t\n\r"
            or 32 <= ord(c) <= 0xD7FF
            or 0xE000 <= ord(c) <= 0xFFFD
            or ord(c) > 0xFFFF
        )
    )


def workbook(data: Snapshot) -> bytes:
    rows: list[list[str | int]] = [
        [
            "Member",
            "Delivery (%)",
            "Scored tasks",
            "Attempts",
            "Early",
            "On time",
            "Late",
            "Excluded",
            "Adjusted",
            "Manual (/100)",
            "Equation",
            "From · Dhaka",
            "Through · Dhaka",
        ]
    ]
    for row in data.rows:
        rows.append(
            [
                row.display_name,
                row.average if row.average is not None else "Unrated",
                row.count,
                row.attempts,
                row.early,
                row.on_time,
                row.late,
                row.excluded,
                row.revised,
                row.manual if row.manual is not None else "Unrated",
                row.equation,
                data.start,
                data.end,
            ]
        )
    content = []
    for n, items in enumerate(rows, 1):
        cells = []
        for i, value in enumerate(items):
            ref = chr(65 + i) + str(n)
            if isinstance(value, int):
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
            else:
                cells.append(
                    f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{literal(value)}</t></is></c>'
                )
        content.append(f'<row r="{n}">' + "".join(cells) + "</row>")

    def link(kind: str, path: str) -> str:
        return f'<Relationships xmlns="{PKG}"><Relationship Id="rId1" Type="{REL}/{kind}" Target="{path}"/></Relationships>'

    output = BytesIO()

    class Archive(ZipFile):
        def part(self, path: str, xml: str) -> None:
            from zipfile import ZipInfo

            self.writestr(ZipInfo(path), xml, compress_type=ZIP_DEFLATED)

    with Archive(output, "w") as z:
        z.part(
            "[Content_Types].xml",
            """<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>""",
        )
        z.part("_rels/.rels", link("officeDocument", "xl/workbook.xml"))
        z.part(
            "xl/workbook.xml",
            f'<workbook xmlns="{MAIN}" xmlns:r="{REL}"><sheets><sheet name="Delivery" sheetId="1" r:id="rId1"/></sheets></workbook>',
        )
        z.part("xl/_rels/workbook.xml.rels", link("worksheet", "worksheets/sheet1.xml"))
        z.part(
            "xl/worksheets/sheet1.xml",
            f'''<worksheet xmlns="{MAIN}">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="11" width="16" customWidth="1"/><col min="12" max="13" width="24" customWidth="1"/></cols>
<sheetData>{"".join(content)}</sheetData><autoFilter ref="A1:M{len(rows)}"/></worksheet>''',
        )
    return output.getvalue()
