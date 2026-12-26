"""What a phone on a bad network has to wait for."""

from tests.test_api.test_api import client, db_session, test_user  # noqa: F401

ORIGIN = {"Origin": "http://localhost:5173"}


def test_long_answers_are_compressed(client):  # noqa: F811
    r = client.get("/api/v1/conditions", headers={**ORIGIN, "Accept-Encoding": "gzip"})
    assert r.headers["content-encoding"] == "gzip"
    assert r.headers["access-control-allow-origin"] == ORIGIN["Origin"]
    assert len(r.json()) > 200


def test_browser_need_not_ask_permission_again_during_one_case(client):  # noqa: F811
    r = client.options("/api/v1/drafts", headers={**ORIGIN, "Access-Control-Request-Method": "PUT"})
    assert int(r.headers["access-control-max-age"]) >= 3600
