"""When the patient is given, a rule that does not apply to that patient must
not fire, and the prompt must carry the patient. Without a patient the engine
behaves exactly as before. The judge is a stub: no key or network is used."""
import json
from types import SimpleNamespace

from clinicalguard.safety import engine

RULES = [
    SimpleNamespace(id=5, condition_id=7, description="Do not use ACE inhibitors in pregnancy.", source="NSTG"),
    SimpleNamespace(id=17, condition_id=7, description="Do not start a beta-blocker in acute decompensated heart failure.", source="NSTG"),
]


class FakeDB:
    def query(self, *_): return self
    def filter(self, *_): return self
    def all(self): return [SimpleNamespace(id=7, name="Hypertension")]


def stub(monkeypatch, content, seen):
    reply = SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=content))], model="gpt-4o", usage=None)
    def create(**kw):
        seen.append(kw["messages"][0]["content"]); return reply
    monkeypatch.setattr(engine, "client", SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create))))


REPLY = json.dumps([
    {"rule_id": 5, "applies": False, "fired": True, "reason": "patient is a 45-year-old man"},
    {"rule_id": 17, "applies": True, "fired": True, "reason": "starts carvedilol"},
])


def test_rule_outside_the_patient_cannot_fire(monkeypatch):
    seen = []
    stub(monkeypatch, REPLY, seen)
    trace = {}
    fired = engine.evaluate_rules_with_llm("Start lisinopril and carvedilol.", RULES, FakeDB(), trace, patient="45-year-old man with heart failure")
    assert [f.rule_id for f in fired] == [17]
    assert "45-year-old man with heart failure" in seen[0] and '"applies"' in seen[0]
    assert trace["not_applicable"] == [5]


def test_without_patient_the_prompt_and_firing_are_unchanged(monkeypatch):
    seen = []
    stub(monkeypatch, REPLY, seen)
    fired = engine.evaluate_rules_with_llm("Start lisinopril and carvedilol.", RULES, FakeDB())
    assert sorted(f.rule_id for f in fired) == [5, 17]
    assert "Patient:" not in seen[0] and '"applies"' not in seen[0]
