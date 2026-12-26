"""Submitting or discarding from an out-of-date tab never replaces or deletes
words saved from another one."""

import uuid

import pytest
from sqlalchemy import text

from clinicalguard.db.session import engine
from tests.test_api.test_api import client, db_session, test_user, valid_payload  # noqa: F401

CASES = "/api/v1/eval-cases"


def save_draft(client, url, words, **extra):  # noqa: F811
    r = client.put(url, json={"condition_ids": [], "form_state": {"query": words}, "screen_id": None, **extra})
    assert r.status_code == 200, r.text
    return r.json()["updated_at"]


@pytest.fixture
def newer_draft(client):  # noqa: F811
    """A draft typed on the phone, then added to on the laptop."""
    did = str(uuid.uuid4())
    url = f"/api/v1/drafts/{did}"
    phone = save_draft(client, url, "phone", base_updated_at=None)
    laptop = save_draft(client, url, "phone and laptop", base_updated_at=phone)
    return did, phone, laptop


def drafts(client):  # noqa: F811
    return {d["id"]: d["form_state"] for d in client.get("/api/v1/drafts").json()}


def test_submit_from_an_old_tab_keeps_the_newer_draft(client, newer_draft):  # noqa: F811
    did, phone, laptop = newer_draft
    before = client.get(f"{CASES}/count").json()["count"]
    r = client.post(CASES, json=valid_payload(draft_id=did, draft_updated_at=phone))
    assert r.status_code == 409, r.text
    assert r.json()["detail"]["conflict"]["form_state"] == {"query": "phone and laptop"}
    assert client.get(f"{CASES}/count").json()["count"] == before
    assert drafts(client)[did] == {"query": "phone and laptop"}

    ok = client.post(CASES, json=valid_payload(draft_id=did, draft_updated_at=laptop))
    assert ok.status_code == 201
    assert did not in drafts(client)


def test_pressing_submit_again_does_not_remove_a_draft_that_moved_on(client, newer_draft):  # noqa: F811
    did, phone, _ = newer_draft
    first = client.post(CASES, json=valid_payload())
    again = client.post(CASES, json=valid_payload(draft_id=did, draft_updated_at=phone))
    assert again.json()["id"] == first.json()["id"]
    assert drafts(client)[did] == {"query": "phone and laptop"}


def test_edit_from_an_old_tab_does_not_replace_the_newer_case(client):  # noqa: F811
    cid = client.post(CASES, json=valid_payload()).json()["id"]
    opened = client.get(f"{CASES}/{cid}").json()["submitted_at"]
    laptop = client.put(f"{CASES}/{cid}", json=valid_payload(query="Laptop words", base_updated_at=opened))
    assert laptop.status_code == 200, laptop.text

    old_tab = client.put(f"{CASES}/{cid}", json=valid_payload(query="Phone words", base_updated_at=opened))
    assert old_tab.status_code == 409
    theirs = old_tab.json()["detail"]["conflict"]
    assert theirs["query"] == "Laptop words"
    assert client.get(f"{CASES}/{cid}").json()["query"] == "Laptop words"

    # Having seen it, the doctor may still choose their own. Sent twice, as when
    # the first reply is lost: the same words are not a conflict.
    mine = valid_payload(query="Phone words", base_updated_at=theirs["updated_at"])
    assert client.put(f"{CASES}/{cid}", json=mine).status_code == 200
    assert client.put(f"{CASES}/{cid}", json=mine).status_code == 200


def test_discard_from_an_old_page_keeps_words_it_never_showed(client, newer_draft):  # noqa: F811
    did, phone, laptop = newer_draft
    assert client.delete(f"/api/v1/drafts/{did}", params={"base_updated_at": phone}).status_code == 409
    assert drafts(client)[did] == {"query": "phone and laptop"}
    assert client.delete(f"/api/v1/drafts/{did}", params={"base_updated_at": laptop}).status_code == 204


def test_two_submits_at_the_same_moment_wait_for_each_other(client, db_session, test_user):  # noqa: F811
    """The check for an identical case and the insert must not interleave with
    another submit by the same author. The first submit's lock is still held
    here (its transaction is never committed), so another connection that wants
    the same author's lock has to wait."""
    client.post(CASES, json=valid_payload())
    held = db_session.execute(text(
        "select count(*) from pg_locks where pid = pg_backend_pid() and locktype = 'advisory' and objid = :u"
    ), {"u": test_user.id}).scalar()
    assert held == 1
    with engine.connect() as other:
        assert other.execute(text("select pg_try_advisory_xact_lock(1, :u)"), {"u": test_user.id}).scalar() is False
