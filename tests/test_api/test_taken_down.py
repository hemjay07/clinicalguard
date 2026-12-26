"""A treatment known to be wrong is not handed out by the public API."""

import pytest

from clinicalguard.api.routers import conditions
from clinicalguard.db.models import (
    Condition,
    ConditionAdverseReaction,
    ConditionFinding,
    ConditionInvestigation,
    ConditionTreatment,
)
from tests.test_api.test_api import client, db_session, test_user  # noqa: F401

DOSE = "Ceftriaxone 50 mg/kg 12-hourly"
CAUTION = "Placeholder caution"
FINDING = "poor feeding"
INVESTIGATION = "Placeholder investigation"


@pytest.fixture
def add_condition(db_session, monkeypatch):  # noqa: F811
    # Fresh caches, so nothing built here outlives the rolled-back rows.
    monkeypatch.setattr(conditions, "_source_material_cache", {})
    dataset_id = db_session.query(Condition).first().dataset_id

    def _add(condition_id: int, name: str) -> int:
        db_session.add(Condition(id=condition_id, dataset_id=dataset_id, name=name, raw_json="{}"))
        db_session.flush()
        db_session.add_all([
            ConditionFinding(condition_id=condition_id, finding_text=FINDING, finding_type="symptom"),
            ConditionInvestigation(condition_id=condition_id, investigation_text=INVESTIGATION),
            ConditionTreatment(condition_id=condition_id, treatment_type="drug_instruction", notes=DOSE),
            ConditionAdverseReaction(condition_id=condition_id, reaction=CAUTION),
        ])
        db_session.commit()
        return condition_id

    return _add


# The first two are spelled as in the guideline data that is loaded.
@pytest.mark.parametrize("name", ["Neonatal Sepsis", "Ectopic Pregnancy", "NEONATAL SEPSIS "])
@pytest.mark.parametrize("page", ["details", "source-material"])
def test_taken_down_treatment_is_not_sent(client, add_condition, name, page):  # noqa: F811
    cid = add_condition(900001, name)
    r = client.get(f"/api/v1/conditions/{cid}/{page}")
    assert r.status_code == 200
    assert r.json()["treatment_taken_down"] is True
    assert DOSE not in r.text
    assert CAUTION not in r.text
    assert FINDING in r.text


@pytest.mark.parametrize("name, pages", [
    ("Neonatal Sepsis", "pages 473 to 474 (500 to 501 in the PDF)"),
    ("Ectopic Pregnancy", "pages 438 to 439 (465 to 466 in the PDF)"),
])
@pytest.mark.parametrize("page", ["details", "source-material"])
def test_the_reader_is_sent_to_the_book(client, add_condition, name, pages, page):  # noqa: F811
    cid = add_condition(900004, name)
    r = client.get(f"/api/v1/conditions/{cid}/{page}")
    assert name in r.text
    assert r.json()["book_pages"] == pages


@pytest.mark.parametrize("name, held_back", [("Neonatal Sepsis", True), ("Ectopic Pregnancy", False)])
@pytest.mark.parametrize("page", ["details", "source-material"])
def test_only_the_sepsis_investigations_are_held_back(client, add_condition, name, held_back, page):  # noqa: F811
    cid = add_condition(900005, name)
    r = client.get(f"/api/v1/conditions/{cid}/{page}")
    assert r.json()["investigations_taken_down"] is held_back
    assert (INVESTIGATION in r.text) is not held_back


@pytest.mark.parametrize("page", ["details", "source-material"])
def test_other_treatments_are_still_sent(client, add_condition, page):  # noqa: F811
    cid = add_condition(900002, "Sepsis of another kind")
    r = client.get(f"/api/v1/conditions/{cid}/{page}")
    assert r.json()["treatment_taken_down"] is False
    assert r.json()["investigations_taken_down"] is False
    assert r.json()["book_pages"] is None
    assert INVESTIGATION in r.text
    assert DOSE in r.text
    assert CAUTION in r.text


def test_taking_down_deletes_nothing(client, add_condition, db_session):  # noqa: F811
    cid = add_condition(900003, "Neonatal Sepsis")
    client.get(f"/api/v1/conditions/{cid}/details")
    client.get(f"/api/v1/conditions/{cid}/source-material")
    assert db_session.query(ConditionTreatment).filter_by(condition_id=cid).one().notes == DOSE
    assert db_session.query(ConditionInvestigation).filter_by(condition_id=cid).one().investigation_text == INVESTIGATION
