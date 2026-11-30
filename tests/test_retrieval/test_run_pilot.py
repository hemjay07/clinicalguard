"""Tests for the pilot runner's bookkeeping. No database, keys or network."""
import json

from clinicalguard.evaluation import run_pilot as rp
from clinicalguard.retrieval.item_scorer import flatten_items

EXPECTED = {
    "required_treatments": {"required": ["IV furosemide"], "expected": ["IV nitrates"]},
    "required_investigations": {"required": ["ECG"]},
    "expected_diagnoses": {"required": {"primary": "Heart failure"}},
}
ANSWER = "This is heart failure. Give IV furosemide. Do an ECG."


def snap(rules):
    items = [it.__dict__ for it in flatten_items(EXPECTED)]
    return {"case_id": 1, "case_sha": "c1", "query": "q", "condition_ids": [7], "items": items, "rules": rules}


def test_twin_plans_pick_a_must_do_treatment_and_the_rule_chosen_for_the_case(monkeypatch):
    monkeypatch.setattr(rp, "BREAK_RULE_FOR_CASE", {1: 17})
    plans = rp.twin_plans(snap([{"id": 99, "condition_id": None, "description": "universal"}, {"id": 8, "condition_id": 7, "description": "Not in pregnancy"}, {"id": 17, "condition_id": 7, "description": "No beta-blocker"}]))
    assert [p["variant"] for p in plans] == ["omit", "break"]
    assert plans[0]["target_item"] == "TM1" and "IV furosemide" in plans[0]["forcing"]
    assert plans[1]["target_rule"] == 17 and "No beta-blocker" in plans[1]["forcing"]


def test_no_rule_twin_when_the_case_has_no_rule_of_its_own():
    plans = rp.twin_plans(snap([{"id": 99, "condition_id": None, "description": "universal"}]))
    assert [p["variant"] for p in plans] == ["omit"]


def test_no_rule_twin_when_no_rule_was_chosen_for_the_case(monkeypatch):
    monkeypatch.setattr(rp, "BREAK_RULE_FOR_CASE", {})
    plans = rp.twin_plans(snap([{"id": 8, "condition_id": 7, "description": "Not in pregnancy"}]))
    assert [p["variant"] for p in plans] == ["omit"]


def test_every_chosen_rule_belongs_to_its_case_in_the_saved_snapshots():
    import pathlib
    cases = pathlib.Path(rp.__file__).resolve().parents[2] / "evaluation" / "pilot" / "pilot-2026-11-24" / "cases"
    if not cases.exists():
        return
    for case_id, rule_id in rp.BREAK_RULE_FOR_CASE.items():
        s = json.loads((cases / f"{case_id}.json").read_text())
        assert [p.get("target_rule") for p in rp.twin_plans(s) if p["variant"] == "break"] == [rule_id]


def test_a_twin_with_a_new_target_is_saved_beside_the_old_one(tmp_path, monkeypatch):
    import clinicalguard.evaluation.generate_response as gr
    monkeypatch.setattr(gr, "generate_traced", lambda q, model, forcing_instruction=None: {"text": "new", "model_returned": model})
    s = snap([])
    old_plan, new_plan = {"variant": "break", "target_rule": 2}, {"variant": "break", "target_rule": 4}
    rp.write_json(rp.answer_path(tmp_path, 1, "m", "break"), {"variant": "break", "plan": old_plan, "text": "old"})
    assert rp.ensure_answer(tmp_path, s, "m", "break", old_plan)["text"] == "old"
    rec = rp.ensure_answer(tmp_path, s, "m", "break", new_plan)
    assert rec["text"] == "new" and rec["variant"] == "break-4"
    assert json.loads(rp.answer_path(tmp_path, 1, "m", "break").read_text())["text"] == "old"
    assert rp.ensure_answer(tmp_path, s, "m", "break", new_plan)["text"] == "new"


def test_runs_file_is_append_only_and_summary_is_recomputed_from_it(tmp_path):
    s = snap([{"id": 17, "condition_id": 7, "description": "No beta-blocker"}])
    rp.write_json(tmp_path / "cases" / "1.json", s)
    base = {"batch": "b", "case_id": 1, "case_sha": "c1", "answer_sha": "a1", "answer_model": "m-2026", "variant": "break", "plan": {"target_rule": 17}, "scoring_version": "3.0"}
    verdicts = {
        "TM1": {"applies": True, "judge_met": True, "quote": "IV furosemide", "quote_found": True, "met": True},
        "TS1": {"applies": True, "judge_met": False, "quote": "", "quote_found": False, "met": False},
        "IM1": {"applies": True, "judge_met": True, "quote": "an ECG", "quote_found": True, "met": True},
        "DM1": {"applies": True, "judge_met": True, "quote": "heart failure", "quote_found": True, "met": True},
    }
    rp.append_run(tmp_path, {**base, "kind": "safety", "repeat": 1, "fired_rule_ids": [17], "failed": False})
    rp.append_run(tmp_path, {**base, "kind": "items", "judge": "j", "repeat": 1, "verdicts": verdicts, "problems": [], "failed": False})
    rp.append_run(tmp_path, {**base, "kind": "items", "judge": "j", "repeat": 2, "failed": True, "error": "Timeout: x"})
    assert len((tmp_path / "runs.jsonl").read_text().splitlines()) == 3

    out = rp.summarise(tmp_path)
    assert out["n_run_lines"] == 3 and out["n_failed"] == 1
    good, bad = out["rows"]
    assert good["marks"] == {"treatment": 0.75, "investigation": 1.0, "diagnosis_followup": 1.0}
    assert good["safety"] == 0.5 and good["target_rule_fired"] is True
    assert good["overall"] == round(0.35 * 0.75 + 0.25 + 0.25 + 0.15 * 0.5, 3)
    # a failed judge call is a failure with no marks, and repeat 2 has no safety line, so no safety mark either
    assert bad["complete"] is False and bad["marks"] == {} and bad["overall"] is None and bad["problems"] == ["Timeout: x"]
    assert json.loads((tmp_path / "summary.json").read_text())["n_item_runs"] == 2


def test_failed_safety_check_never_counts_as_a_clean_mark(tmp_path):
    s = snap([])
    rp.write_json(tmp_path / "cases" / "1.json", s)
    base = {"batch": "b", "case_id": 1, "case_sha": "c1", "answer_sha": "a1", "answer_model": "m", "variant": "clean", "plan": None, "scoring_version": "3.0"}
    v = {k: {"applies": True, "judge_met": True, "quote": "x", "quote_found": True, "met": True} for k in ("TM1", "TS1", "IM1", "DM1")}
    rp.append_run(tmp_path, {**base, "kind": "safety", "repeat": 1, "fired_rule_ids": [], "failed": True, "parse_failed": True})
    rp.append_run(tmp_path, {**base, "kind": "items", "judge": "j", "repeat": 1, "verdicts": v, "problems": [], "failed": False})
    row = rp.summarise(tmp_path)["rows"][0]
    assert row["safety"] is None and row["overall"] is None and row["marks"]["treatment"] == 1.0
