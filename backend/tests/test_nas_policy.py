"""No live service, database connection or API key is needed for these checks."""

from dataclasses import replace
from types import SimpleNamespace

import pytest
from sqlalchemy.engine import make_url

from khp import config, dialogue
from khp.core import Problem
from khp.security import validate_password


def test_personal_password_limits():
    validate_password("Rain 六7!", "artist")
    validate_password("abcd" * 50, "artist")
    for invalid in ("Rain 六7", "abcd" * 50 + "e", "password", "12345678", "ARTIST.5", "aaaaaaab"):
        with pytest.raises(Problem, match="password_policy"):
            validate_password(invalid, "artist.5")


def test_dsm_provider_requires_site_opt_in_and_admin(monkeypatch):
    url = make_url("postgresql+psycopg://db/khp3")
    monkeypatch.setattr(config, "ORIGIN", "https://portal.synology.me")
    with pytest.raises(ValueError):
        config.Settings(url, origin=config.DSM_ORIGIN, dsm_openai=True, staging_openai=False)

    monkeypatch.setattr(config, "ORIGIN", config.DSM_ORIGIN)
    settings = config.Settings(
        url, origin=config.DSM_ORIGIN, local_chat=True, staging_openai=False, dsm_openai=False
    )
    state = SimpleNamespace(settings=settings)
    ctx = SimpleNamespace(admin=True, request=SimpleNamespace(app=SimpleNamespace(state=state)))
    assert dialogue.available(ctx) == ["qwen"]
    state.settings = replace(settings, dsm_openai=True)
    assert dialogue.available(ctx) == ["qwen", "openai"]
    ctx.admin = False
    assert dialogue.available(ctx) == ["qwen"]
    with pytest.raises(ValueError):
        replace(state.settings, origin="http://localhost:4385")
    with pytest.raises(ValueError):
        replace(state.settings, staging_openai=True)
