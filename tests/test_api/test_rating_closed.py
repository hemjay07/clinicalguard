"""The rating task is closed until the ethics answer: nothing new is written,
and nothing that was saved is lost."""

import pytest

from clinicalguard.api.routers import decomposition
from clinicalguard.config import settings
from clinicalguard.db.models import DecompositionResponse
from tests.test_api.test_api import client, db_session, decomp_payload, test_user  # noqa: F401

URL = "/api/v1/decomposition/responses"


@pytest.fixture
def saved(client, monkeypatch):  # noqa: F811
    """An answer from when the task was open."""
    with monkeypatch.context() as m:
        m.setattr(decomposition, "RATING_OPEN", True)
        assert client.put(f"{URL}/1", json=decomp_payload(reason="Before it closed.")).status_code == 200


def rows(db, user):
    db.expire_all()
    found = db.query(DecompositionResponse).filter_by(rater_user_id=user.id).all()
    return {r.item_id: r.reason for r in found}


def test_it_is_closed():
    assert decomposition.RATING_OPEN is False


@pytest.mark.parametrize("item_id", [1, 2, 99])
def test_no_answer_is_written_or_changed(client, db_session, test_user, saved, item_id):  # noqa: F811
    r = client.put(f"{URL}/{item_id}", json=decomp_payload(reason="After it closed."))
    assert r.status_code == 403
    assert rows(db_session, test_user) == {1: "Before it closed."}


def test_what_was_saved_can_still_be_read_and_exported(client, saved, monkeypatch):  # noqa: F811
    assert [a["reason"] for a in client.get(URL).json()] == ["Before it closed."]
    monkeypatch.setattr(settings, "owner_email", "drtest@example.com")
    assert "Before it closed." in client.get("/api/v1/decomposition/export").text
