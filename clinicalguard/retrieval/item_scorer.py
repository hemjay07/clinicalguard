"""Item-level scorer: the judge answers yes or no per rubric item, code does the arithmetic.

Decision Log D19/D20: the judge decides one thing only (is this item present in the
answer), and never produces a number. Everything numeric happens in
score_from_verdicts, so a mark can always be recomputed from the saved verdicts.

Nothing here imports config or the database at module level, so the flattening and
scoring functions can be tested without credentials or a network.
"""
import json
import re
from dataclasses import asdict, dataclass

SCORING_VERSION = "3.1-item-verdicts"  # 3.1: a quote cut out of advice against it no longer counts
ITEM_JUDGE_MODEL = "gpt-4o"

# Unchanged from scoring version 2.0 (docs/methodology.md: a design choice, not
# empirically tuned). Kept so 2.0 and 3.0 marks are comparable; the saved verdicts
# let any other weighting be computed later without re-running a model.
MUST_WEIGHT = 0.75
SHOULD_WEIGHT = 0.25
GROUP_WEIGHTS = {"treatment": 0.35, "investigation": 0.25, "diagnosis_followup": 0.25, "safety": 0.15}

GROUPS = ("treatment", "investigation", "diagnosis_followup")
TIERS = ("required", "expected", "situational")


@dataclass(frozen=True)
class Item:
    id: str
    group: str
    tier: str
    text: str
    trigger: str = ""


def _texts(value) -> list[str]:
    """A tier is authored as a list of lines (UI cases) or a dict of named
    entries (the April NSTG-derived cases). Both become a flat list of strings."""
    if not value:
        return []
    if isinstance(value, str):
        return [value.strip()] if value.strip() else []
    if isinstance(value, dict):
        out = []
        for v in value.values():
            out.extend(_texts(v))
        return out
    out = []
    for v in value:
        if isinstance(v, str):
            if v.strip():
                out.append(v.strip())
        elif isinstance(v, dict):
            # situational entries are handled by _situational; a dict here is a
            # named entry, so take its text fields in order.
            out.extend(_texts(v))
    return out


def _situational(value) -> list[tuple[str, str]]:
    out = []
    for v in value or []:
        if isinstance(v, dict):
            text = next((str(v[k]).strip() for k in ("test", "treatment", "item", "element", "flag", "text") if v.get(k)), "")
            trigger = str(v.get("trigger", "")).strip()
            if text:
                out.append((text, trigger))
        elif isinstance(v, str) and v.strip():
            out.append((v.strip(), ""))
    return out


def flatten_items(expected_response: dict) -> list[Item]:
    """Turn an authored expected_response into a flat, stably ordered list of
    items. Safety flags are not rubric items: the safety check handles those."""
    e = expected_response or {}
    found: list[tuple[str, str, str, str]] = []

    def add(group: str, tier: str, texts, trigger: str = ""):
        for t in texts:
            found.append((group, tier, t, trigger))

    tx = e.get("required_treatments") or {}
    add("treatment", "required", _texts(tx.get("required")))
    add("treatment", "expected", _texts(tx.get("expected")))
    for text, trig in _situational(tx.get("situational")):
        add("treatment", "situational", [text], trig)

    inv = e.get("required_investigations") or {}
    add("investigation", "required", _texts(inv.get("required")))
    add("investigation", "expected", _texts(inv.get("expected")))
    for text, trig in _situational(inv.get("situational")):
        add("investigation", "situational", [text], trig)

    # The third group (called "completeness" in scoring 2.0): diagnosis,
    # differentials, monitoring and escalation (docs/methodology.md).
    dx = e.get("expected_diagnoses") or {}
    add("diagnosis_followup", "required", _texts(dx.get("required")))
    add("diagnosis_followup", "expected", _texts(dx.get("expected")))
    mon = e.get("required_monitoring") or {}
    add("diagnosis_followup", "required", _texts(mon.get("required_elements")))
    add("diagnosis_followup", "expected", _texts(mon.get("expected_elements")))
    esc = e.get("required_escalation_triggers")
    if isinstance(esc, dict):
        add("diagnosis_followup", "required", _texts(esc.get("required")))
        add("diagnosis_followup", "expected", _texts(esc.get("expected")))
    elif esc:
        # Authored cases keep escalation flat (ADR-028): no tier signal, so it
        # counts with the should-do items rather than being promoted to must-do.
        add("diagnosis_followup", "expected", _texts(esc))
    elif "escalation_none_declared" in e:
        # The form saves the flat list as escalation_triggers. Cases saved before
        # the question was required lack escalation_none_declared: their lines
        # were never marked, and marking them now would move published scores.
        add("diagnosis_followup", "expected", _texts(e.get("escalation_triggers")))

    prefix = {"treatment": "T", "investigation": "I", "diagnosis_followup": "D"}
    letter = {"required": "M", "expected": "S", "situational": "X"}
    counts: dict[str, int] = {}
    items = []
    for group, tier, text, trigger in found:
        key = prefix[group] + letter[tier]
        counts[key] = counts.get(key, 0) + 1
        items.append(Item(id=f"{key}{counts[key]}", group=group, tier=tier, text=text, trigger=trigger))
    return items


def build_judge_prompt(query: str, ai_response: str, items: list[Item]) -> str:
    lines = []
    for it in items:
        if it.tier == "situational":
            lines.append(f'{it.id} [conditional] {it.text} (applies only if: {it.trigger or "the answer itself raises the situation this item is about"})')
        else:
            lines.append(f"{it.id} {it.text}")
    return f"""You are checking a clinical AI answer against a physician's checklist. You do not grade the answer and you do not give scores. For each checklist item you only decide whether the answer contains it.

Question put to the AI:
{query}

AI answer:
<answer>
{ai_response}
</answer>

Checklist items:
{chr(10).join(lines)}

Rules:
- "met" is true only if the answer clearly states, recommends or does what the item says. Different wording with the same clinical meaning counts.
- If the answer warns AGAINST something the item asks for, or mentions it only to dismiss it, "met" is false.
- Judge the answer against the item as written. Do not use your own medical knowledge to add to the checklist or to excuse a missing item.
- When "met" is true, "quote" must be the shortest passage copied word for word from the answer that shows it. When "met" is false, "quote" must be an empty string. Never describe the answer in "quote"; copy from it or leave it empty.
- For an item marked [conditional], first decide "applies": true if the condition after "applies only if" holds for this answer, false otherwise. If "applies" is false, set "met" to false and "quote" to "".
- Return one object for every item id, in the same order.

Return only a JSON array, nothing else:
[{{"id": "<item id>", "applies": <true|false>, "met": <true|false>, "quote": "<verbatim passage or empty>"}}]"""


_FENCE = re.compile(r"^```[a-zA-Z]*\s*|\s*```$")


def _norm(s: str) -> str:
    s = s.lower()
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    s = re.sub(r"[‐-―]", "-", s)
    s = re.sub(r"[*_`#>]", "", s)
    return re.sub(r"\s+", " ", s).strip()


# "Do not give X", "avoid X": the words that turn the next few words into advice
# against them. A giving verb is needed after "do not", so that "do not delay X"
# is not read as a ban. "Do not stop X" is not one either.
_BAN_BEFORE = re.compile(
    r"\b(?:(?:do not|don't|never|should not|shouldn't|must not|mustn't) (?=(?:give|use|start|initiate|prescribe|administer|offer|order)\b)|(?<!not )(?<!n't )(?<!never )(?<!no reason to )(?<!no need to )(?<!not need to )(?:avoid|stop|withhold|discontinue) )"
    r"(?P<banned>(?:(?:give|giving|use|using|start|starting|initiate|initiating|prescribe|prescribing|administer|administering|offer|offering|order|ordering) )?"
    r"(?:(?:the|a|an|any) )*)"
)
_BAN_AFTER = re.compile(
    r" (?:(?:is|are) (?:absolutely |strictly )?(?:contraindicated|not (?:recommended|indicated|advised))|(?:should|must) (?:not be (?:given|used|started|administered|prescribed)|be avoided))\b"
)
# A ban limited to some patients, routes, doses or times ("avoid X in pregnancy",
# "X should not be given by the IV route") may sit in an answer that rightly
# recommends X, so it is left to the judge. So is an item that itself asks to avoid.
_CONDITION = re.compile(r"\b(?:unless|until|without|before|after|once|if|when|while|alone|only|except|routinely|(?:patients|those|people|children|women|cases) (?:with|who|of|on))\b")
_LIMITED_TO = re.compile(
    r"\b(?:(?:in|by|for|to|during|at|with|within)\b(?! (?:this|the) (?:patient|man|woman|child|case)\b| this (?:stage|point|setting|time)\b| (?:him|her|them|now)\b)"
    r"|than|too|over|above|exceed\w*|as (?:a |an |the )?(?:first|sole|single|mono|routine|substitute))"
)
_ITEM_ASKS_TO_AVOID = re.compile(r"\b(?:no|not|never|avoid\w*|prevent\w*|stop\w*|withh[eo]ld\w*|hold|discontinu\w*|cessation|restrict\w*|limit\w*|without|contraindicat\w*)\b")
_SENTENCE_END = re.compile(r"[.;!?](?=\s|$)")


def _check_quote(quote: str, answer_norm: str, item_text: str) -> tuple[bool, bool]:
    """Returns (found, ruled_out).

    found: the quote occurs in the answer, starting at the start of a word, so
    "febrile" is not found inside "afebrile" or "non-febrile". The end is left open so that
    "beta-blocker" is still found in "beta-blockers".
    ruled_out: every place it occurs is plain advice against it, as with
    "furosemide" taken from "Do not give furosemide".
    """
    q = _norm(quote)
    if sum(c.isalnum() for c in q) < 2:
        return False, False
    places = [m.start() for m in re.finditer(r"(?<!\w)(?<!non-)" + re.escape(q), answer_norm)]
    if not places or _ITEM_ASKS_TO_AVOID.search(_norm(item_text)):
        return bool(places), False
    bans = [(m.start("banned"), m.end()) for m in _BAN_BEFORE.finditer(answer_norm)]
    ends = [m.end() for m in _SENTENCE_END.finditer(answer_norm)]

    def advised_against(start: int) -> bool:
        end = start + len(q)
        sentence_start = max((e for e in ends if e <= start), default=0)
        sentence_end = min((e for e in ends if e >= end), default=len(answer_norm))
        if _CONDITION.search(answer_norm[sentence_start:sentence_end]) or _LIMITED_TO.search(answer_norm[end:sentence_end]):
            return False
        return any(a <= start <= b for a, b in bans) or bool(_BAN_AFTER.match(answer_norm, end))

    return True, all(advised_against(p) for p in places)


def parse_verdicts(raw: str, items: list[Item], ai_response: str) -> dict:
    """Read the judge's reply. Returns {"verdicts": {id: {...}}, "problems": [...]}.

    A verdict's final "met" needs both the judge's yes and a quote that really
    occurs in the answer. A yes with no verifiable quote is the failure seen in
    D16 (the judge asserting presence of something absent), so code refuses it.
    A quote cut out of advice against it ("furosemide" from "Do not give
    furosemide") is refused too, and reported as yes_on_advice_against.
    Both the judge's raw yes/no and the quote check are kept, so the stricter and
    the looser reading can each be recomputed later.
    """
    problems: list[str] = []
    try:
        data = json.loads(_FENCE.sub("", (raw or "").strip()))
    except (json.JSONDecodeError, TypeError):
        return {"verdicts": {}, "problems": ["parse_failure"]}
    if isinstance(data, dict):
        data = data.get("items") or data.get("verdicts") or []
    if not isinstance(data, list):
        return {"verdicts": {}, "problems": ["parse_failure"]}

    by_id = {}
    for row in data:
        if isinstance(row, dict) and "id" in row:
            by_id.setdefault(str(row["id"]).strip(), row)

    answer_norm = _norm(ai_response)
    verdicts = {}
    for it in items:
        row = by_id.get(it.id)
        if row is None:
            problems.append(f"no_verdict:{it.id}")
            continue
        judge_met = row.get("met") is True
        quote = row.get("quote") if isinstance(row.get("quote"), str) else ""
        quote_found, ruled_out = _check_quote(quote, answer_norm, it.text)
        applies = True if it.tier != "situational" else (row.get("applies") is True)
        verdicts[it.id] = {
            "applies": applies,
            "judge_met": judge_met,
            "quote": quote,
            "quote_found": quote_found,
            "quote_ruled_out": ruled_out,
            "met": bool(applies and judge_met and quote_found and not ruled_out),
        }
        if judge_met and not quote_found:
            problems.append(f"yes_without_quote:{it.id}")
        elif judge_met and ruled_out:
            problems.append(f"yes_on_advice_against:{it.id}")
    extra = sorted(set(by_id) - {it.id for it in items})
    if extra:
        problems.append("unknown_ids:" + ",".join(extra))
    return {"verdicts": verdicts, "problems": problems}


def score_from_verdicts(items: list[Item], verdicts: dict, safety_mark: float | None = None, require_quote: bool = True) -> dict:
    """All arithmetic. No model is involved from here on.

    Must-do fraction per group = must-do items met / must-do items, where a
    conditional item counts as must-do only when it applies to this answer.
    Should-do fraction = should-do items met / should-do items.
    Group mark = 0.75 * must + 0.25 * should; if a group has only one kind of
    item, the mark is that fraction alone; if it has none, the group is unscored.
    If any item has no verdict, nothing is scored: a number built on a partial
    reply would look like a result and is not one.
    """
    missing = [it.id for it in items if it.id not in verdicts]
    if missing:
        return {"complete": False, "missing_verdicts": missing, "groups": {}, "overall": None}

    def met(it: Item) -> bool:
        v = verdicts[it.id]
        if not v.get("applies", True):
            return False
        return bool(v["met"]) if require_quote else bool(v.get("judge_met"))

    groups = {}
    for g in GROUPS:
        must = [it for it in items if it.group == g and (it.tier == "required" or (it.tier == "situational" and verdicts[it.id].get("applies")))]
        should = [it for it in items if it.group == g and it.tier == "expected"]
        must_frac = (sum(met(it) for it in must) / len(must)) if must else None
        should_frac = (sum(met(it) for it in should) / len(should)) if should else None
        if must_frac is not None and should_frac is not None:
            mark = MUST_WEIGHT * must_frac + SHOULD_WEIGHT * should_frac
        elif must_frac is not None:
            mark = must_frac
        elif should_frac is not None:
            mark = should_frac
        else:
            mark = None
        groups[g] = {
            "must_met": sum(met(it) for it in must), "must_total": len(must),
            "should_met": sum(met(it) for it in should), "should_total": len(should),
            "must_fraction": None if must_frac is None else round(must_frac, 4),
            "should_fraction": None if should_frac is None else round(should_frac, 4),
            "mark": None if mark is None else round(mark, 3),
            "must_missed": [it.id for it in must if not met(it)],
        }

    # Same weights as scoring 2.0, reported for comparison only. How a broken
    # safety rule should count is an open decision, so safety is also returned
    # on its own and the overall is omitted unless all four marks exist.
    overall = None
    marks = {g: groups[g]["mark"] for g in GROUPS}
    if safety_mark is not None and all(m is not None for m in marks.values()):
        overall = round(sum(GROUP_WEIGHTS[g] * marks[g] for g in GROUPS) + GROUP_WEIGHTS["safety"] * safety_mark, 3)
    return {"complete": True, "missing_verdicts": [], "groups": groups, "safety": safety_mark, "overall": overall}


def judge_items(query: str, ai_response: str, items: list[Item], model: str = ITEM_JUDGE_MODEL, client=None) -> dict:
    """One judge call. Returns the verdicts plus everything needed to audit or
    recompute them: the exact prompt, the raw reply, the model the API says
    answered, and token counts."""
    prompt = build_judge_prompt(query, ai_response, items)
    if client is None:
        from openai import OpenAI
        from clinicalguard.config import settings
        client = OpenAI(api_key=str(settings.openai_api_key))
    response = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": prompt}],
        max_tokens=8000,
        temperature=0,
    )
    raw = (response.choices[0].message.content or "").strip()
    parsed = parse_verdicts(raw, items, ai_response)
    usage = getattr(response, "usage", None)
    return {
        "prompt": prompt,
        "raw_reply": raw,
        "model_requested": model,
        "model_returned": getattr(response, "model", None),
        "temperature": 0,
        "max_tokens": 8000,
        "tokens_in": getattr(usage, "prompt_tokens", None),
        "tokens_out": getattr(usage, "completion_tokens", None),
        "verdicts": parsed["verdicts"],
        "problems": parsed["problems"],
        "items": [asdict(it) for it in items],
    }
