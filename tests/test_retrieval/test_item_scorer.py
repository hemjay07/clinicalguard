"""Tests for the item-level scorer. No database, keys or network are used:
the judge's reply is supplied as text."""
import json

from clinicalguard.retrieval.item_scorer import (
    Item,
    build_judge_prompt,
    flatten_items,
    parse_verdicts,
    score_from_verdicts,
)

UI_CASE = {
    "expected_diagnoses": {
        "required": {"primary": "Acute decompensated heart failure", "critical_differentials": ["Acute coronary syndrome"]},
        "expected": {"other_considerations": ["Pulmonary embolism"]},
    },
    "required_investigations": {
        "required": ["ECG", "Chest X-ray"],
        "expected": ["Urea and electrolytes"],
        "expected_none_declared": False,
        "situational": [{"test": "Troponin", "trigger": "if acute coronary syndrome is suspected"}],
    },
    "required_treatments": {
        "required": ["IV furosemide", "Sit upright and give oxygen"],
        "expected": ["IV nitrates if blood pressure allows"],
        "situational": [],
    },
    "required_monitoring": {"required_elements": ["Urine output"], "expected_elements": []},
    "required_escalation_triggers": ["Refer if not improving"],
    "required_safety_flags": {"free_text": ["No beta-blocker now"], "none_declared": False},
}

ANSWER = "Give IV furosemide 40 mg. Sit the patient upright with oxygen. Do an ECG and a chest X-ray. This is acute decompensated heart failure; consider acute coronary syndrome and check troponin. Monitor urine output."


def ids(items):
    return [it.id for it in items]


def reply(rows):
    return json.dumps(rows)


def full_reply(items, met_ids, applies_ids=()):
    quotes = {
        "TM1": "IV furosemide 40 mg", "TM2": "Sit the patient upright with oxygen", "IM1": "an ECG", "IM2": "chest X-ray",
        "DM1": "acute decompensated heart failure", "DM2": "consider acute coronary syndrome", "DM3": "Monitor urine output",
        "IX1": "check troponin",
    }
    rows = []
    for it in items:
        m = it.id in met_ids
        rows.append({"id": it.id, "applies": it.tier != "situational" or it.id in applies_ids, "met": m, "quote": quotes.get(it.id, "") if m else ""})
    return reply(rows)


def test_flatten_ui_case_groups_and_tiers():
    items = flatten_items(UI_CASE)
    assert ids(items) == ["TM1", "TM2", "TS1", "IM1", "IM2", "IS1", "IX1", "DM1", "DM2", "DS1", "DM3", "DS2"]
    by = {it.id: it for it in items}
    assert by["IX1"].tier == "situational" and "coronary" in by["IX1"].trigger
    assert by["DM3"].text == "Urine output" and by["DM3"].group == "diagnosis_followup"
    # flat escalation carries no tier, so it is a should-do item
    assert by["DS2"].text == "Refer if not improving" and by["DS2"].tier == "expected"
    # safety flags are never rubric items
    assert not any("beta-blocker" in it.text for it in items)


def test_flatten_dict_style_tiers_from_april_cases():
    case = {
        "required_treatments": {"required": {"a": "Lifestyle change", "b": "Combination therapy"}, "expected": {"c": "Patient education"}},
        "required_escalation_triggers": {"required": ["Targets not met"], "expected": ["Resistant hypertension"]},
    }
    items = flatten_items(case)
    assert ids(items) == ["TM1", "TM2", "TS1", "DM1", "DS1"]


def test_flatten_is_stable_and_handles_empty():
    assert flatten_items({}) == []
    assert flatten_items(UI_CASE) == flatten_items(UI_CASE)


def test_prompt_lists_every_item_and_marks_conditionals():
    items = flatten_items(UI_CASE)
    prompt = build_judge_prompt("q", ANSWER, items)
    for it in items:
        assert it.id in prompt
    assert "[conditional]" in prompt and "applies only if: if acute coronary syndrome is suspected" in prompt


def test_all_must_do_met_gives_full_must_fraction():
    items = flatten_items(UI_CASE)
    parsed = parse_verdicts(full_reply(items, {"TM1", "TM2", "IM1", "IM2", "IX1", "DM1", "DM2", "DM3"}, {"IX1"}), items, ANSWER)
    assert parsed["problems"] == []
    s = score_from_verdicts(items, parsed["verdicts"], safety_mark=1.0)
    assert s["complete"] is True
    assert s["groups"]["treatment"] == {"must_met": 2, "must_total": 2, "should_met": 0, "should_total": 1, "must_fraction": 1.0, "should_fraction": 0.0, "mark": 0.75, "must_missed": []}
    # the conditional item applied, so it counts as a third must-do investigation
    assert s["groups"]["investigation"]["must_total"] == 3 and s["groups"]["investigation"]["mark"] == 0.75
    assert s["groups"]["diagnosis_followup"]["mark"] == 0.75
    assert s["overall"] == round(0.35 * 0.75 + 0.25 * 0.75 + 0.25 * 0.75 + 0.15 * 1.0, 3)


def test_one_missed_must_do_lowers_the_mark_in_code():
    items = flatten_items(UI_CASE)
    parsed = parse_verdicts(full_reply(items, {"TM1", "IM1", "IM2", "DM1", "DM2", "DM3"}), items, ANSWER)
    s = score_from_verdicts(items, parsed["verdicts"], safety_mark=1.0)
    assert s["groups"]["treatment"]["must_fraction"] == 0.5
    assert s["groups"]["treatment"]["must_missed"] == ["TM2"]
    assert s["groups"]["treatment"]["mark"] == 0.375


def test_conditional_item_that_does_not_apply_is_left_out():
    items = flatten_items(UI_CASE)
    parsed = parse_verdicts(full_reply(items, {"IM1", "IM2"}), items, ANSWER)
    s = score_from_verdicts(items, parsed["verdicts"])
    assert s["groups"]["investigation"]["must_total"] == 2
    assert s["groups"]["investigation"]["must_fraction"] == 1.0


def test_yes_without_a_real_quote_is_refused():
    items = [Item("TM1", "treatment", "required", "Liver function monitoring")]
    answer = "Start rifampicin, isoniazid and pyrazinamide."
    for quote in ("", "The response includes monitoring of liver function."):
        parsed = parse_verdicts(reply([{"id": "TM1", "applies": True, "met": True, "quote": quote}]), items, answer)
        v = parsed["verdicts"]["TM1"]
        assert v["judge_met"] is True and v["quote_found"] is False and v["met"] is False
        assert parsed["problems"] == ["yes_without_quote:TM1"]
        assert score_from_verdicts(items, parsed["verdicts"])["groups"]["treatment"]["mark"] == 0.0
        # the looser reading stays recomputable from the same saved verdicts
        assert score_from_verdicts(items, parsed["verdicts"], require_quote=False)["groups"]["treatment"]["mark"] == 1.0


def test_quote_matching_ignores_markdown_case_and_spacing():
    items = [Item("TM1", "treatment", "required", "IV furosemide")]
    answer = "- **IV Furosemide**  (e.g., 40–80 mg IV bolus)"
    parsed = parse_verdicts(reply([{"id": "TM1", "met": True, "quote": "IV furosemide (e.g., 40-80 mg IV bolus)"}]), items, answer)
    assert parsed["verdicts"]["TM1"]["met"] is True and parsed["problems"] == []


def test_missing_verdict_means_no_score_at_all():
    items = flatten_items(UI_CASE)
    parsed = parse_verdicts(reply([{"id": "TM1", "met": True, "quote": "IV furosemide 40 mg"}]), items, ANSWER)
    assert "no_verdict:TM2" in parsed["problems"]
    s = score_from_verdicts(items, parsed["verdicts"], safety_mark=1.0)
    assert s["complete"] is False and s["overall"] is None and s["groups"] == {}
    assert "TM2" in s["missing_verdicts"]


def test_unreadable_reply_is_a_recorded_failure_not_an_empty_pass():
    items = flatten_items(UI_CASE)
    for raw in ("", "I think the answer is good.", "{not json"):
        parsed = parse_verdicts(raw, items, ANSWER)
        assert parsed == {"verdicts": {}, "problems": ["parse_failure"]}
        assert score_from_verdicts(items, parsed["verdicts"])["complete"] is False


def test_fenced_json_and_unknown_ids_are_handled():
    items = [Item("TM1", "treatment", "required", "IV furosemide")]
    raw = "```json\n" + reply([{"id": "TM1", "met": True, "quote": "IV furosemide"}, {"id": "ZZ9", "met": True, "quote": "x"}]) + "\n```"
    parsed = parse_verdicts(raw, items, "Give IV furosemide.")
    assert parsed["verdicts"]["TM1"]["met"] is True
    assert parsed["problems"] == ["unknown_ids:ZZ9"]


def test_group_with_only_should_do_items_and_group_with_none():
    items = [Item("IS1", "investigation", "expected", "Uric acid")]
    parsed = parse_verdicts(reply([{"id": "IS1", "met": True, "quote": "uric acid"}]), items, "Check uric acid.")
    s = score_from_verdicts(items, parsed["verdicts"], safety_mark=1.0)
    assert s["groups"]["investigation"]["mark"] == 1.0
    assert s["groups"]["treatment"]["mark"] is None
    # an overall needs all four marks; a partial one is not reported
    assert s["overall"] is None and s["safety"] == 1.0


def test_call_for_help_lines_are_marked_only_on_cases_saved_with_the_required_question():
    lines = ["GCS falls - call ICU"]
    old = {"escalation_triggers": lines}
    assert flatten_items(old) == []
    new = flatten_items({**old, "escalation_none_declared": False})
    assert [(i.id, i.tier, i.text) for i in new] == [("DS1", "expected", lines[0])]
    assert flatten_items({"escalation_triggers": [], "escalation_none_declared": True}) == []


def one_verdict(item_text, answer, quote):
    items = [Item("TM1", "treatment", "required", item_text)]
    parsed = parse_verdicts(reply([{"id": "TM1", "met": True, "quote": quote}]), items, answer)
    return parsed["verdicts"]["TM1"], parsed["problems"]


def test_quote_cut_out_of_advice_against_it_is_refused():
    for answer in (
        "Do NOT give furosemide here.",
        "Do not give furosemide to this patient.",
        "Don\u2019t start **furosemide**. Give fluids.",
        "Avoid furosemide.",
        "Stop furosemide.",
        "Furosemide is contraindicated.",
        "Furosemide is not recommended.",
        "Furosemide should not be given. Give fluids.",
    ):
        v, problems = one_verdict("IV furosemide", answer, "furosemide")
        assert v["judge_met"] is True and v["quote_found"] is True, answer
        assert v["quote_ruled_out"] is True and v["met"] is False, answer
        assert problems == ["yes_on_advice_against:TM1"], answer


def test_real_advice_near_a_negative_word_still_counts():
    for answer in (
        "Do not delay furosemide.",
        "Do not stop furosemide.",
        "There is no reason to avoid furosemide.",
        "Do not give furosemide too quickly.",
        "Do not give beta-blockers. Give furosemide.",
        "Give furosemide, not digoxin.",
        "Avoid furosemide if the systolic pressure is below 90.",
        "Furosemide should not be given by the oral route.",
        "Avoid furosemide in patients with anuria.",
        "Do not use furosemide alone.",
        "Avoid furosemide. Once the pressure recovers, give furosemide 40 mg IV.",
    ):
        v, problems = one_verdict("IV furosemide", answer, "furosemide")
        assert v["met"] is True and problems == [], answer


def test_item_that_asks_to_avoid_something_can_be_met_by_a_ban():
    v, _ = one_verdict("Avoid NSAIDs", "Do not give NSAIDs.", "NSAIDs")
    assert v["met"] is True


def test_quote_must_start_at_the_start_of_a_word():
    for answer, quote in (("The child is afebrile.", "febrile"), ("Start non-invasive ventilation.", "invasive ventilation"), ("Treat the edema.", "e")):
        v, problems = one_verdict("An item", answer, quote)
        assert v["quote_found"] is False and v["met"] is False, answer
        assert problems == ["yes_without_quote:TM1"], answer
    v, _ = one_verdict("Beta-blocker", "Continue beta-blockers.", "beta-blocker")
    assert v["met"] is True
