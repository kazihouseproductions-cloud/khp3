import os
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy.engine import URL, make_url

DSM_ORIGIN = "https://portal.kazihouseproductions.synology.me"
ORIGIN = DSM_ORIGIN if os.getenv("KHP_DSM_SITE") == "1" else "https://portal.synology.me"


def database_url(role: str = "API") -> URL:
    password_path = os.getenv(f"KHP_{role}_PASSWORD_FILE")
    if password_path:
        return URL.create(
            "postgresql+psycopg",
            username="khp_" + role.lower(),
            password=Path(password_path).read_text(encoding="utf8").strip(),
            host="db",
            database="khp3",
            port=5432,
        )
    key = f"KHP_{role}_DATABASE_URL"
    source = os.getenv(key + "_FILE")
    raw = Path(source).read_text().strip() if source else os.environ[key]
    url = make_url(raw)
    if url.drivername not in ("postgresql", "postgresql+psycopg") or not url.database:
        raise ValueError("A PostgreSQL URL with an explicit database is required")
    return url.set(drivername="postgresql+psycopg")


@dataclass(frozen=True)
class Settings:
    url: URL
    origin: str = ORIGIN
    static: Path = Path(__file__).resolve().parents[1] / "static"
    storage: Path = Path(os.getenv("KHP_STORAGE", "private"))
    reserve_floor: int = 50_000_000_000
    text_image_profile: str | None = os.getenv("KHP_TEXT_IMAGE_PROFILE")
    reference_image_profile: str | None = os.getenv("KHP_REFERENCE_IMAGE_PROFILE")
    embedding_profile: str | None = os.getenv("KHP_BGE_PROFILE")
    journal_key_file: str | None = os.getenv("KHP_JOURNAL_KEY_FILE")
    local_chat: bool = os.getenv("KHP_LOCAL_CHAT") == "1"
    staging_openai: bool = os.getenv("KHP_STAGING_OPENAI") == "1"
    dsm_openai: bool = os.getenv("KHP_DSM_OPENAI") == "1"

    def __post_init__(self) -> None:
        for profile in (
            self.text_image_profile,
            self.reference_image_profile,
            self.embedding_profile,
        ):
            if profile is not None and not re.fullmatch("[a-f0-9]{64}", profile):
                raise ValueError("Invalid local model profile digest")
        parsed = urlparse(self.origin)
        if self.staging_openai and self.origin == ORIGIN:
            raise ValueError("External chat requires an isolated loopback preview")
        if self.dsm_openai and (
            self.staging_openai or self.origin != DSM_ORIGIN or ORIGIN != DSM_ORIGIN
        ):
            raise ValueError("NAS chat requires the approved DSM site")
        if self.origin != ORIGIN and not (
            parsed.hostname in {"localhost", "127.0.0.1"}
            and parsed.port
            and self.origin == f"{parsed.scheme}://{parsed.hostname}:{parsed.port}"
            and parsed.scheme in {"http", "https"}
        ):
            raise ValueError(
                "Only the production origin or an explicit loopback test port is allowed"
            )
