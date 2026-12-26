"""A draft save never writes over a version the client has not seen, and a note
from the older form is kept without being put to the AI."""

import json
import uuid

from clinicalguard.db.models import EvalCase
from clinicalguard.evaluation.question import question_for
from tests.test_api.test_api import client, db_session, test_user, valid_payload  # noqa: F401


def body(text, **extra):
    return {"condition_ids": [], "form_state": {"query": text}, "screen_id": None, **extra}


def test_save_over_an_unseen_version_is_refused_with_that_version(client):  # noqa: F811
    url = f"/api/v1/drafts/{uuid.uuid4()}"
    first = client.put(url, json=body("phone", base_updated_at=None)).json()
    laptop = client.put(url, json=body("laptop", base_updated_at=first["updated_at"]))
    assert laptop.status_code == 200, laptop.text

    stale = client.put(url, json=body("phone again", base_updated_at=first["updated_at"]))
    assert stale.status_code == 409
    assert stale.json()["detail"]["conflict"]["form_state"] == {"query": "laptop"}
    assert client.put(url, json=body("x", base_updated_at=None)).status_code == 409


def test_same_text_or_an_older_client_is_still_accepted(client):  # noqa: F811
    url = f"/api/v1/drafts/{uuid.uuid4()}"
    client.put(url, json=body("one"))
    assert client.put(url, json=body("one", base_updated_at="stale")).status_code == 200
    assert client.put(url, json=body("two")).status_code == 200


def test_earlier_note_is_stored_but_not_part_of_the_question(client, db_session):  # noqa: F811
    payload = valid_payload(query_scope="What next?", earlier_note="private note")
    created = client.post("/api/v1/eval-cases", json=payload)
    assert created.status_code == 201, created.text
    row = db_session.query(EvalCase).filter_by(id=created.json()["id"]).first()
    expected = json.loads(row.expected_response)
    assert expected["earlier_note"] == "private note"
    assert "private note" not in question_for(row.query, expected)
