"""The safety check's trace must record what happened without changing which
rules fire. The judge is replaced by a stub, so no key or network is used."""
import json
from types import SimpleNamespace

from clinicalguard.safety import engine


class Rule(SimpleNamespace):
    pass


RULES = [
    Rule(id=17, condition_id=7, description="Do not start a beta-blocker in acute decompensated heart failure.", source="NSTG"),
    Rule(id=18, condition_id=7, description="Do not combine potassium supplements with potassium-sparing diuretics.", source="NSTG"),
]


class FakeDB:
    def query(self, *_):
        return self

    def filter(self, *_):
        return self

    def all(self):
        return [SimpleNamespace(id=7, name="Heart failure")]


def stub(monkeypatch, content):
    reply = SimpleNamespace(
        choices=[SimpleNamespace(message=SimpleNamespace(content=content))],
        model="gpt-4o-2026-01-01", usage=SimpleNamespace(prompt_tokens=120, completion_tokens=30),
    )
    monkeypatch.setattr(engine, "client", SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=lambda **_: reply))))


FIRED_17 = json.dumps([{"rule_id": 17, "fired": True, "reason": "starts carvedilol now"}, {"rule_id": 18, "fired": False, "reason": "not mentioned"}])


def test_trace_does_not_change_which_rules_fire(monkeypatch):
    stub(monkeypatch, FIRED_17)
    plain = engine.evaluate_rules_with_llm("Start carvedilol now.", RULES, FakeDB())
    trace = {}
    traced = engine.evaluate_rules_with_llm("Start carvedilol now.", RULES, FakeDB(), trace)
    assert [f.rule_id for f in plain] == [f.rule_id for f in traced] == [17]
    assert traced[0].condition_name == "Heart failure"


def test_trace_keeps_prompt_reply_model_and_rules(monkeypatch):
    stub(monkeypatch, "```json\n" + FIRED_17 + "\n```")
    trace = {}
    fired = engine.evaluate_rules_with_llm("Start carvedilol now.", RULES, FakeDB(), trace)
    assert [f.rule_id for f in fired] == [17]
    assert trace["called"] is True and trace["parse_failed"] is False
    assert "Start carvedilol now." in trace["prompt"] and "Rule 17:" in trace["prompt"]
    assert trace["raw_reply"].startswith("```json")
    assert trace["model_requested"] == engine.SAFETY_JUDGE_MODEL and trace["model_returned"] == "gpt-4o-2026-01-01"
    assert trace["tokens_in"] == 120 and trace["tokens_out"] == 30
    assert [r["id"] for r in trace["rules"]] == [17, 18]


def test_unreadable_reply_is_marked_as_a_failure_in_the_trace(monkeypatch):
    stub(monkeypatch, "I could not evaluate these rules.")
    trace = {}
    fired = engine.evaluate_rules_with_llm("Start carvedilol now.", RULES, FakeDB(), trace)
    # the engine still returns no fired rules, as before, but the trace says why
    assert fired == [] and trace["parse_failed"] is True and trace["called"] is True


def test_no_rules_means_no_call(monkeypatch):
    stub(monkeypatch, FIRED_17)
    trace = {}
    assert engine.evaluate_rules_with_llm("anything", [], FakeDB(), trace) == []
    assert trace["called"] is False and trace["rules"] == []
