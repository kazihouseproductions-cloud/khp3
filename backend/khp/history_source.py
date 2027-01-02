"""Strict private interchange for independently verified Workspace export projections."""

from collections import Counter
from datetime import datetime
from typing import Annotated, Literal

from pydantic import AwareDatetime, Field, StringConstraints, model_validator

from .core import DHAKA, Day, Model, require
from .security import username_key

Key = Annotated[str, StringConstraints(min_length=1, max_length=120, pattern=r"^[^\x00-\x1f]+$")]
Site = Literal["mayapur", "ogopogo", "game_dev", "office", "school"]
Code = Annotated[str, StringConstraints(pattern="^[0-9]{1,3}$")]
Time = Annotated[str, StringConstraints(pattern="^[0-9]{2}:[0-9]{2}(:[0-9]{2})?$")]
SITES = {
    "mayapur": "Ogopogo",
    "ogopogo": "Mayapur",
    "game_dev": "Game_Dev",
    "office": "Office",
    "school": "School",
}
READERS = {"mayapur": "Ogopogo", "ogopogo": "Mayapur", "game_dev": "Ogopogo"}
DATASETS = (
    "accounts",
    "workplaces",
    "access",
    "memberships",
    "bindings",
    "settings",
    "punches",
    "reviews",
    "overrides",
)


class Account(Model):
    id: Key
    username: Key
    display: Key
    test: bool
    disabled: bool


class Scoped(Model):
    id: Key
    workplace: Site


class Workplace(Scoped):
    name: Key


class Membership(Scoped):
    account: Key | None


class Access(Scoped):
    account: Key
    role: Key | None = None


class Binding(Scoped):
    member: Key
    pin: str | None = Field(max_length=32)
    held: bool


class Source(Scoped):
    enabled: bool
    shared_from: Site | None
    last_sync: str | None = Field(default=None, max_length=80)


class Punch(Scoped):
    member: Key | None
    pin: Key
    local: Annotated[
        str, StringConstraints(pattern=r"^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(\.\d{1,6})?$")
    ]
    code: Code
    sensor: Key
    verification: Code

    def facts(self) -> tuple[str, ...]:
        return self.pin, self.local, self.code, self.sensor, self.verification


class Daily(Scoped):
    member: Key | None
    pin: Key | None = None
    day: Day
    note: str | None = Field(default=None, max_length=12000)


class DailyReview(Daily):
    status: str | None = Field(max_length=128)


class Override(Daily):
    start: Time | None
    end: Time | None


class Snapshot(Model):
    exported_at: AwareDatetime
    accounts: list[Account]
    workplaces: list[Workplace]
    access: list[Access]
    memberships: list[Membership]
    bindings: list[Binding]
    settings: list[Source]
    punches: list[Punch]
    reviews: list[DailyReview]
    overrides: list[Override]

    @model_validator(mode="after")
    def relations(self) -> "Snapshot":
        accounts = {a.id for a in self.accounts}
        names = [username_key(a.username) for a in self.accounts if not a.test]
        require(
            len(accounts) == len(self.accounts) and len(names) == len(set(names)),
            422,
            "duplicate_account",
        )
        require(
            len(self.workplaces) == len(SITES)
            and {w.workplace: w.name for w in self.workplaces} == SITES
            and all(w.id == w.workplace for w in self.workplaces),
            422,
            "crosswalk_changed",
        )
        require(
            {s.workplace for s in self.settings} == set(SITES) and len(self.settings) == len(SITES),
            422,
            "settings_changed",
        )
        for s in self.settings:
            require(
                s.enabled == (s.workplace in ("mayapur", "ogopogo"))
                and s.shared_from == ("mayapur" if s.workplace == "game_dev" else None),
                422,
                "source_changed",
            )
            if s.last_sync:
                require(datetime.fromisoformat(s.last_sync).tzinfo, 422, "sync_timezone_missing")
        for rows in (
            self.access,
            self.memberships,
            self.bindings,
            self.settings,
            self.punches,
            self.reviews,
            self.overrides,
        ):
            require(len(rows) == len({(r.workplace, r.id) for r in rows}), 422, "duplicate_row")
        for member in self.memberships:
            require(member.account is None or member.account in accounts, 422, "unknown_account")
        require(all(a.account in accounts for a in self.access), 422, "unknown_access")
        keys = {(m.workplace, m.id) for m in self.memberships}
        require(all((b.workplace, b.member) in keys for b in self.bindings), 422, "unknown_binding")
        for punch in self.punches:
            datetime.fromisoformat(punch.local)
        return self


def reconcile(snapshot: Snapshot) -> tuple[list[dict[str, object]], dict[str, int]]:
    members = {(m.workplace, m.id): m.account for m in snapshot.memberships}
    inactive = {a.id for a in snapshot.accounts if a.test or a.disabled}
    bindings = Counter(
        (b.workplace, b.pin.strip()) for b in snapshot.bindings if b.pin and b.pin.strip()
    )
    held = {(b.workplace, b.pin.strip()) for b in snapshot.bindings if b.pin and b.held}
    primary = {e.id: e for e in snapshot.punches if e.workplace == "mayapur"}
    counts = {key: len(getattr(snapshot, key)) for key in DATASETS}
    counts.update(
        real_accounts=sum(not a.test for a in snapshot.accounts),
        pairs=0,
        unpaired_shared=0,
        unresolved_punches=0,
        unresolved_reviews=0,
        unresolved_overrides=0,
    )
    results: list[dict[str, object]] = []
    record: Punch | Daily
    for dataset, records in (
        ("punches", snapshot.punches),
        ("reviews", snapshot.reviews),
        ("overrides", snapshot.overrides),
    ):
        for record in records:
            site = record.workplace
            issues = []
            member_key = (site, record.member or "")
            account = members.get(member_key)
            if not account:
                issues.append(
                    "missing_reference"
                    if not record.member
                    else "missing_member"
                    if member_key not in members
                    else "missing_account"
                )
                counts["unresolved_" + dataset] += 1
            elif account in inactive:
                issues.append("inactive")
            raw = None
            source = None
            if isinstance(record, Punch):
                raw = datetime.fromisoformat(record.local)
                pin = record.pin.strip()
                if not pin.isascii() or not pin.isdigit() or len(pin) > 16:
                    issues.append("pin_format")
                if (site, pin) in held or bindings[site, pin] > 1:
                    issues.append("pin_hold")
                if raw.microsecond or "." in record.local:
                    issues.append("precision")
                if record.code not in ("0", "1") or site == "ogopogo":
                    issues.append("unconfirmed_direction")
                if int(record.verification) > 255:
                    issues.append("verification")
                if site not in READERS:
                    issues.append("inactive_source")
                source = site
                if site == "game_dev":
                    original = primary.get(record.id)
                    if original and record.facts() == original.facts():
                        counts["pairs"] += 1
                        source = "mayapur"
                        other = members.get(("mayapur", original.member or ""))
                        if not other or other != account:
                            issues.append("attribution_differs")
                    else:
                        counts["unpaired_shared"] += 1
                        issues.append("unmatched_shared")
                issues.append("historical_assignment")
            results.append(
                {
                    "dataset": dataset,
                    "workplace": site,
                    "legacy_id": record.id,
                    "account": account,
                    "issues": issues,
                    "office": READERS.get(site),
                    "raw": raw,
                    "instant": raw.replace(tzinfo=DHAKA) if raw else None,
                    "source": source,
                }
            )
    counts["candidate_groups"] = counts["punches"] - counts["pairs"]
    return results, counts
