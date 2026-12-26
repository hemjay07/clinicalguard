"""Drafts have a size limit and a number limit. A refusal names the limit, says
what to do, and leaves everything already saved as it was."""

import uuid

from clinicalguard.db.models import CaseDraft
from tests.test_api.test_api import client, db_session, make_user, test_user, valid_payload  # noqa: F401

MAX_DRAFT_BYTES = 500_000
MAX_DRAFTS = 50


def body(text):
    return {"condition_ids": [], "form_state": {"query": text}, "screen_id": None}


def new_url():
    return f"/api/v1/drafts/{uuid.uuid4()}"


def fill(db_session, user, n):  # noqa: F811
    db_session.add_all(
        CaseDraft(id=uuid.uuid4(), user_id=user.id, condition_ids=[], form_state={"query": str(i)}) for i in range(n)
    )
    db_session.commit()


def test_a_draft_that_is_too_long_is_refused_and_the_saved_one_kept(client):  # noqa: F811
    url = new_url()
    assert client.put(url, json=body("short")).status_code == 200
    r = client.put(url, json=body("x" * (MAX_DRAFT_BYTES + 1)))
    assert r.status_code == 413, r.text[:200]
    assert r.json()["detail"]["limit"] == "size"
    assert r.json()["detail"]["errors"] == [
        "This case is not saved to your account yet. It is too long: the most we can hold is about 500,000 characters. "
        "Make it shorter."
    ]
    assert [d["form_state"] for d in client.get("/api/v1/drafts").json()] == [{"query": "short"}]
    # Shortened, it saves again.
    assert client.put(url, json=body("x" * (MAX_DRAFT_BYTES - 1000))).status_code == 200


def test_the_size_counts_every_part_of_the_draft(client):  # noqa: F811
    long = "x" * (MAX_DRAFT_BYTES + 1)
    assert client.put(new_url(), json={**body("a"), "condition_ids": [{"subtype": long}]}).status_code == 413
    assert client.put(new_url(), json={**body("a"), "screen_id": long}).status_code == 413


def test_one_draft_too_many_is_refused_but_the_others_still_save(client, db_session, test_user):  # noqa: F811
    fill(db_session, test_user, MAX_DRAFTS - 1)
    last = new_url()
    assert client.put(last, json=body("the last one")).status_code == 200

    extra = new_url()
    r = client.put(extra, json=body("one more"))
    assert r.status_code == 422, r.text
    assert r.json()["detail"]["limit"] == "count"
    assert r.json()["detail"]["errors"] == [
        "This case is not saved to your account yet. You have 50 unfinished cases, the most an account can hold. "
        "Submit or discard one of the others to make room."
    ]

    assert client.put(last, json=body("the last one, longer")).status_code == 200
    assert client.delete(last).status_code == 204
    assert client.put(extra, json=body("one more")).status_code == 200


def test_another_doctors_drafts_do_not_count(client, db_session):  # noqa: F811
    fill(db_session, make_user(db_session, "other@example.com", "Dr Other"), MAX_DRAFTS)
    assert client.put(new_url(), json=body("mine")).status_code == 200


def test_a_case_whose_draft_was_refused_can_still_be_submitted(client, db_session, test_user):  # noqa: F811
    fill(db_session, test_user, MAX_DRAFTS)
    did = str(uuid.uuid4())
    assert client.put(f"/api/v1/drafts/{did}", json=body("one more")).status_code == 422
    r = client.post("/api/v1/eval-cases", json=valid_payload(draft_id=did, draft_updated_at=None))
    assert r.status_code == 201, r.text
