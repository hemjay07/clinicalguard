"""Usage: python -m clinicalguard.evaluation.rescore_safety BATCH [patient|facts]. patient = the engine judges applicability (writes safety-v2.jsonl); facts = code drops rules from case_facts.json first, engine unchanged (writes safety-v3.jsonl).
Post-hoc (Amendment 3 follow-up): rescore safety for every saved answer with
the patient given to the engine. Writes safety-v2.jsonl beside runs.jsonl and
never touches runs.jsonl. Skips (answer, repeat) pairs already written."""
import glob, json, sys
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from clinicalguard.safety import engine
from clinicalguard.safety.applicability import filter_rules

B = Path(sys.argv[1]); MODE = sys.argv[2] if len(sys.argv) > 2 else "patient"
OUT = B / ("safety-v2.jsonl" if MODE == "patient" else "safety-v3.jsonl")
FACTS = json.load(open(Path(__file__).resolve().parents[1] / "safety" / "case_facts_pilot.json"))
class FakeDB:
    def query(self, *_): return self
    def filter(self, *_): return self
    def all(self): return []
done = set()
if OUT.exists():
    for l in OUT.read_text().splitlines():
        d = json.loads(l)
        if not d["failed"]: done.add((d["answer_sha"], d["repeat"]))
for f in sorted(glob.glob(str(B / "answers/*.json"))):
    a = json.load(open(f)); c = json.load(open(B / f"cases/{a['case_id']}.json"))
    rules = [SimpleNamespace(id=r["id"], condition_id=r.get("condition_id"), description=r["description"], source=r.get("source", "")) for r in c["rules"]]
    for rep in (1, 2, 3):
        if (a["answer_sha"], rep) in done: continue
        tr = {}
        try:
            if MODE == "patient":
                fired = engine.evaluate_rules_with_llm(a["text"], rules, FakeDB(), tr, patient=c["query"]); na = tr.get("not_applicable", [])
            else:
                kept, na = filter_rules(rules, FACTS.get(str(a["case_id"])))
                fired = engine.evaluate_rules_with_llm(a["text"], kept, FakeDB(), tr)
            rec = {"failed": tr.get("parse_failed", False), "fired_rule_ids": [x.rule_id for x in fired], "not_applicable": na}
        except Exception as e:
            rec = {"failed": True, "error": f"{type(e).__name__}: {e}"[:300]}
        rec.update({"case_id": a["case_id"], "answer_sha": a["answer_sha"], "answer_model": a["model_requested"], "variant": a["variant"],
                    "plan": a.get("plan"), "repeat": rep, "at": datetime.now(timezone.utc).isoformat(), "raw_reply": tr.get("raw_reply")})
        with OUT.open("a") as o: o.write(json.dumps(rec) + "\n")
    print("done", f.split("/")[-1], flush=True)
