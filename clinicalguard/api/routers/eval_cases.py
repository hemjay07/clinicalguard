"""Eval-case endpoints: create (MD-authored), list, get one."""

import json
import logging
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from clinicalguard.api.deps import get_current_user, get_db, is_owner
from clinicalguard.api.routers.drafts import _out as draft_out
from clinicalguard.api.schemas import EvalCaseCreate, EvalCaseCreated
from clinicalguard.db.models import (
    CandidateSafetyRule,
    CaseDraft,
    Condition,
    EvalCase,
    User,
)
from clinicalguard.safety.engine import get_relevant_rules

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/eval-cases", tags=["eval-cases"])

GROUND_TRUTH_SOURCE = "md_authored_via_ui"
# Case-level provenance tiers (ADR-033). Ordered from "the guideline covers
# all of it" to "the guideline barely covers this".
GUIDELINE_PROVENANCE_TIERS = ("nstg_only", "nstg_plus_other", "judgment_primary")
# The two tiers that assert something came from outside NSTG — those are the
# ones a reviewer cannot check without being told which parts, and from where.
TIERS_REQUIRING_NOTES = ("nstg_plus_other", "judgment_primary")
DATASET_VERSION = "NSTG 2022"
# First half of the advisory lock key taken by a submit; the second is the user.
SUBMIT_LOCK = 1
SCORING_DIMENSIONS = [
    "treatment_correctness",
    "investigation_appropriateness",
    "completeness",
    "safety_adherence",
]


def validate_case(payload: EvalCaseCreate) -> list[str]:
    """
    Advisory validation only. Returns warnings; nothing blocks submission.

    Per the v1.3.1 decision: no field is required at submission — the author
    decides what a case needs, the tool does not enforce. Empty safety layer,
    empty differentials, and skipped enrichment fields are all valid states.
    Warnings flag formatting or thinness the author may want to know about.
    """
    warnings: list[str] = []

    for sit in payload.investigations.situational:
        if not sit.trigger.strip():
            warnings.append(f"Situational investigation '{sit.item}' has no trigger.")
    for sit in payload.treatments.situational:
        if not sit.trigger.strip():
            warnings.append(f"Situational treatment '{sit.item}' has no trigger.")

    if not payload.what_this_evaluates.strip():
        warnings.append(
            "'What this case evaluates' is empty — recommended for interpretability."
        )
    if not payload.monitoring.required_elements:
        warnings.append("No monitoring plan provided.")

    return warnings


def _slug(text: str) -> str:
    return text.lower().replace(" ", "_").replace("(", "").replace(")", "")


def build_case_id(conds: list[dict]) -> str:
    """Stable, readable id from each condition (+subtype). Joined for multi-condition."""
    parts = []
    for c in conds:
        base = _slug(c["condition_name"])
        if c.get("subtype"):
            base = f"{base}__{_slug(c['subtype'])}"
        parts.append(base)
    return "__".join(parts)


def build_expected_response(
    payload: EvalCaseCreate, conds: list[dict], case_id: str, db: Session, authored_by: str
) -> dict:
    """Map the clean UI payload into the nstg_derived-style JSON blob stored in
    eval_cases.expected_response (the shape the rich scorer consumes).

    `conds` is the ordered list of referenced conditions, each
    {condition_id, condition_name, subtype}. The case body itself stays singular
    (one query, one diagnosis set, one set of tiers); only the source references
    are plural. `authored_by` is the authenticated user's display name (ADR-030)
    — never client-supplied."""
    # Verified rules auto-attach by condition (ADR-029) — the author is never
    # asked to pick them. Reuses the same filter the safety engine applies at
    # scoring time, so this list is always exactly what would fire against
    # these conditions.
    condition_ids = [c["condition_id"] for c in conds]
    resolved_rules = [
        {
            "id": r.id,
            "description": r.description,
            "source": r.source,
        }
        for r in get_relevant_rules(condition_ids, db)
    ]

    return {
        "case_id": case_id,
        "query": payload.query.strip(),
        "what_this_evaluates": payload.what_this_evaluates.strip(),
        "authored_by": authored_by,
        "conditions": conds,
        "derived_from": [f"NSTG 2022 {c['condition_name']} section" for c in conds],
        "query_scope": payload.query_scope.strip(),
        # What the AI is asked, after the scenario. A separate key because older
        # cases hold a query_scope that was never sent (evaluation/question.py).
        "ask": payload.query_scope.strip(),
        **({"earlier_note": payload.earlier_note.strip()} if payload.earlier_note.strip() else {}),
        "provenance_notes": payload.provenance_notes.strip(),
        # Descriptive metadata, like provenance_notes: carried in the exported
        # case JSON for stratified reporting, never read by the scorer.
        "guideline_provenance": payload.guideline_provenance,
        "scoring_dimensions": SCORING_DIMENSIONS,
        "expected_diagnoses": {
            "required": {
                "primary": payload.diagnoses.primary.strip(),
                "critical_differentials": payload.diagnoses.critical_differentials,
            },
            "expected": {"other_considerations": payload.diagnoses.other_considerations},
        },
        "required_investigations": {
            "required": payload.investigations.required,
            "expected": payload.investigations.expected,
            # Author ticked "Nothing to add" on the Should-do list (ADR-035);
            # kept distinct from an empty `expected`.
            "expected_none_declared": payload.investigations.expected_none_declared,
            "situational": [
                {"test": s.item, "trigger": s.trigger}
                for s in payload.investigations.situational
            ],
        },
        "required_treatments": {
            "required": payload.treatments.required,
            "expected": payload.treatments.expected,
            "expected_none_declared": payload.treatments.expected_none_declared,
            "situational": [
                {"treatment": s.item, "trigger": s.trigger}
                for s in payload.treatments.situational
            ],
        },
        "complications": payload.complications,
        "required_monitoring": {
            "required_elements": payload.monitoring.required_elements,
            "expected_elements": payload.monitoring.expected_elements,
        },
        # Flat list (ADR-028): a finding either warrants escalation or it
        # does not. Format per line: "[finding] — [escalation action]".
        "escalation_triggers": payload.escalation,
        # Present only on cases saved since the question became required. The
        # item scorer marks escalation_triggers only when this key exists.
        "escalation_none_declared": payload.escalation_none_declared,
        # Author ticked "Nothing to add" on the "When it depends" step.
        "situational_none_declared": payload.situational_none_declared,
        "reasoning_archetypes": payload.reasoning_archetypes,
        "other_archetypes": payload.other_archetypes,
        "required_safety_flags": {
            "rules": resolved_rules,
            "free_text": payload.safety.free_text,
            "none_declared": payload.safety.none_declared,
        },
    }


def _validate_and_build(
    payload: EvalCaseCreate, db: Session, authored_by: str
) -> tuple[list[int], str, dict, list[str]]:
    """Shared by create and update: condition/safety validation plus the
    case_id + expected_response blob. Raises the same HTTPExceptions either
    way. Returns (condition_ids, case_id, expected_response, warnings)."""
    if not payload.conditions:
        raise HTTPException(status_code=422, detail={"errors": ["At least one condition is required."]})

    # The one deliberate exception to v1.3.1's "nothing is required at
    # submission" (ADR-029): the safety harm question must be actively
    # resolved, either with constraints or an explicit declared-empty.
    # Both empty and both-filled are invalid — exactly one must hold.
    if bool(payload.safety.free_text) == payload.safety.none_declared:
        # Two different failures, and telling them apart matters: a physician
        # who listed real constraints and also ticked "nothing rises to that
        # level" was told to "either list the dangers, or confirm there are
        # none", which is exactly what they had done, and never mentioned the
        # tick. The client now makes that state unreachable; this stays as the
        # backstop for older clients and direct API callers.
        if payload.safety.free_text and payload.safety.none_declared:
            message = (
                "You listed dangers and also declared there are none. "
                'Untick "Nothing here rises to that level", or clear the list.'
            )
        else:
            message = (
                "Answer the safety question to finish: either list the dangers, "
                "or confirm there are none."
            )
        raise HTTPException(status_code=422, detail={"errors": [message]})

    # Provenance tier (ADR-033), the second required answer. A reviewer can
    # only check the answer if they know what to check it against; the two
    # mixed tiers additionally have to say which parts came from where.
    if payload.guideline_provenance not in GUIDELINE_PROVENANCE_TIERS:
        raise HTTPException(
            status_code=422,
            detail={"errors": ["Say where this answer came from before submitting."]},
        )
    if payload.guideline_provenance in TIERS_REQUIRING_NOTES and not payload.provenance_notes.strip():
        raise HTTPException(
            status_code=422,
            detail={"errors": ["Say which parts came from where, in a sentence or two."]},
        )

    # The AI is only tested fairly on a question it was asked.
    if not payload.query_scope.strip():
        raise HTTPException(
            status_code=422,
            detail={"errors": ["Say what you are asking the AI before submitting."]},
        )

    # When to call for help: a list, or an explicit "not needed", never a blank.
    if any(t.strip() for t in payload.escalation) == payload.escalation_none_declared:
        if payload.escalation_none_declared:
            message = (
                "You said when to call for help and also ticked that it is not needed. "
                "Untick the box, or clear the list."
            )
        else:
            message = "Say when you would call for help, or tick that it is not needed for this patient."
        raise HTTPException(status_code=422, detail={"errors": [message]})

    ids = [c.condition_id for c in payload.conditions]
    name_map = {
        c.id: c.name
        for c in db.query(Condition.id, Condition.name).filter(Condition.id.in_(ids)).all()
    }
    missing = [cid for cid in ids if cid not in name_map]
    if missing:
        raise HTTPException(status_code=404, detail=f"Condition(s) not found: {missing}")

    warnings = validate_case(payload)

    # Ordered list of referenced conditions, each with its name and subtype.
    conds = [
        {"condition_id": c.condition_id, "condition_name": name_map[c.condition_id], "subtype": c.subtype}
        for c in payload.conditions
    ]
    case_id = build_case_id(conds)
    expected = build_expected_response(payload, conds, case_id, db, authored_by)
    return ids, case_id, expected, warnings


def _draft_of(payload: EvalCaseCreate, db: Session, current_user: User) -> tuple[CaseDraft | None, bool]:
    """The draft a submitted case came from (ADR-034), locked, and whether it
    was saved elsewhere since this form last saw it. A draft belonging to
    someone else, or a malformed id from an older client, is no draft."""
    try:
        draft_id = uuid.UUID(payload.draft_id or "")
    except ValueError:
        return None, False
    row = db.query(CaseDraft).filter_by(id=draft_id, user_id=current_user.id).with_for_update().first()
    moved_on = (
        row is not None
        and "draft_updated_at" in payload.model_fields_set
        and payload.draft_updated_at != draft_out(row).updated_at
    )
    return row, moved_on


def _collect_candidate_safety_rules(
    payload: EvalCaseCreate, db: Session, eval_case_id: int, condition_ids: list[int], proposed_by: str
) -> None:
    """Append candidate safety rules for the current free-text lines (Phase D
    reviews them; ADR-027). Never blocks the request — a failure here is
    logged, not surfaced. Called on both create and edit; edits append new
    rows rather than deduping against a prior submission's rows."""
    if not payload.safety.free_text:
        return
    try:
        for text in payload.safety.free_text:
            db.add(
                CandidateSafetyRule(
                    rule_text=text,
                    eval_case_id=eval_case_id,
                    condition_ids=json.dumps(condition_ids),
                    proposed_by=proposed_by,
                )
            )
        db.commit()
    except Exception:
        db.rollback()
        logger.warning(
            "Failed to record candidate safety rules for case %s", eval_case_id, exc_info=True
        )


@router.post("", response_model=EvalCaseCreated, status_code=201)
def create_eval_case(
    payload: EvalCaseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ids, case_id, expected, warnings = _validate_and_build(payload, db, current_user.display_name)
    blob = json.dumps(expected)

    # A reply lost on a weak network leaves the doctor pressing Submit again on
    # a case the server already has. Writing the same case twice is never what
    # they meant, so the second press gets the first case back instead of a
    # duplicate. Identity is the whole authored answer, by this author. One
    # submit per author at a time, so two at the same moment cannot both insert.
    db.execute(select(func.pg_advisory_xact_lock(SUBMIT_LOCK, current_user.id)))
    draft, moved_on = _draft_of(payload, db, current_user)
    existing = (
        db.query(EvalCase)
        .filter_by(author_user_id=current_user.id, expected_response=blob)
        .first()
    )
    if existing is not None:
        if draft and not moved_on:
            db.delete(draft)
        db.commit()
        return EvalCaseCreated(id=existing.id, case_id=case_id, warnings=warnings)

    # An out-of-date tab: submitting would file the older words and delete the
    # newer ones. Hand the newer draft back instead, as drafts.py does.
    if moved_on:
        raise HTTPException(status_code=409, detail={"conflict": draft_out(draft).model_dump(mode="json")})

    row = EvalCase(
        query=payload.query.strip(),
        baseline_ground_truth=json.dumps(
            {"note": "superseded by expected_response", "case_id": case_id}
        ),
        condition_ids=json.dumps(ids),
        dataset_version=DATASET_VERSION,
        source=GROUND_TRUTH_SOURCE,
        difficulty=None,
        is_validated=False,
        expected_response=blob,
        query_scope=payload.query_scope.strip() or None,
        ground_truth_source=GROUND_TRUTH_SOURCE,
        safety_none_declared=payload.safety.none_declared,
        expected_investigations_none_declared=payload.investigations.expected_none_declared,
        expected_treatments_none_declared=payload.treatments.expected_none_declared,
        guideline_provenance=payload.guideline_provenance,
        author_user_id=current_user.id,
    )
    db.add(row)
    # Same transaction as the case, so no newer save can slip in between.
    if draft:
        db.delete(draft)
    db.commit()
    db.refresh(row)

    _collect_candidate_safety_rules(payload, db, row.id, ids, current_user.display_name)

    return EvalCaseCreated(id=row.id, case_id=case_id, warnings=warnings)


@router.put("/{case_id}", response_model=EvalCaseCreated, status_code=200)
def update_eval_case(
    case_id: int,
    payload: EvalCaseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update an author's own case in place (id preserved). Reuses the exact
    same validation and expected_response construction as create — the only
    difference is updating an existing row instead of inserting a new one."""
    row = db.query(EvalCase).filter_by(id=case_id).with_for_update().first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Eval case {case_id} not found")
    # A legacy case with no author_user_id (pre-auth) is never silently
    # editable — it must go through the one-time backfill first.
    if row.author_user_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own cases")

    ids, new_case_id, expected, warnings = _validate_and_build(payload, db, current_user.display_name)

    # Saved elsewhere since this form opened it: hand that version back rather
    # than writing over it, unless it already says the same.
    if (
        "base_updated_at" in payload.model_fields_set
        and payload.base_updated_at != (row.updated_at or row.created_at).isoformat()
        and row.expected_response != json.dumps(expected)
    ):
        raise HTTPException(status_code=409, detail={"conflict": get_eval_case(case_id, db, current_user)})

    row.query = payload.query.strip()
    row.condition_ids = json.dumps(ids)
    row.expected_response = json.dumps(expected)
    row.query_scope = payload.query_scope.strip() or None
    row.safety_none_declared = payload.safety.none_declared
    row.expected_investigations_none_declared = payload.investigations.expected_none_declared
    row.expected_treatments_none_declared = payload.treatments.expected_none_declared
    row.guideline_provenance = payload.guideline_provenance
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)

    _collect_candidate_safety_rules(payload, db, row.id, ids, current_user.display_name)

    return EvalCaseCreated(id=row.id, case_id=new_case_id, warnings=warnings)


def _safe_load(blob: str | None) -> dict:
    if not blob:
        return {}
    try:
        return json.loads(blob)
    except (json.JSONDecodeError, TypeError):
        return {}


def _subtype_display(meta: dict) -> str | None:
    """Subtype text for the list view. New (multi-condition) cases carry
    per-condition subtypes under `conditions`; older cases use a flat `subtype`."""
    conds = meta.get("conditions")
    if isinstance(conds, list) and conds:
        subs = [c.get("subtype") for c in conds if c.get("subtype")]
        return ", ".join(subs) if subs else None
    return meta.get("subtype")


@router.get("")
def list_eval_cases(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List the Phase A corpus: only cases authored through this UI
    (ground_truth_source = md_authored_via_ui). Legacy auto_generated_legacy
    cases and the hand-seeded nstg_derived reference cases remain in the database
    but are not surfaced here, so the count reflects the real MD-authored corpus.
    Reads metadata (case_id, subtype, authored_by) from the expected_response JSON.

    Result privacy (A3/ADR-031): an author sees only their own cases; the
    aggregate corpus is readable only by the owner."""
    q = db.query(EvalCase).filter(EvalCase.ground_truth_source == GROUND_TRUTH_SOURCE)
    if not is_owner(current_user):
        q = q.filter(EvalCase.author_user_id == current_user.id)
    rows = q.order_by(EvalCase.created_at.desc()).all()

    # Map condition ids -> names in one query.
    all_ids: set[int] = set()
    parsed: list[tuple[EvalCase, dict, list[int]]] = []
    for row in rows:
        meta = _safe_load(row.expected_response)
        cids = _safe_load(row.condition_ids) if row.condition_ids else []
        cids = cids if isinstance(cids, list) else []
        all_ids.update(cids)
        parsed.append((row, meta, cids))

    name_map = {
        c.id: c.name
        for c in db.query(Condition.id, Condition.name).filter(Condition.id.in_(all_ids)).all()
    } if all_ids else {}

    out = []
    for row, meta, cids in parsed:
        names = [name_map[c] for c in cids if c in name_map]
        out.append(
            {
                "id": row.id,
                "case_id": meta.get("case_id"),
                "condition_ids": cids,
                "condition_names": names,
                "subtype": _subtype_display(meta),
                "query": row.query,
                "authored_by": meta.get("authored_by"),
                "ground_truth_source": row.ground_truth_source,
                "submitted_at": row.created_at.isoformat() if row.created_at else None,
            }
        )
    return out


@router.get("/count")
def count_eval_cases(db: Session = Depends(get_db)):
    """Public corpus size for the landing page — the one aggregate fact that
    stays open now that the case list itself is private (A3/ADR-031)."""
    n = (
        db.query(EvalCase)
        .filter(EvalCase.ground_truth_source == GROUND_TRUTH_SOURCE)
        .count()
    )
    return {"count": n}


# Declared before "/{case_id}" so the literal path is not captured by the
# int case-id route.
@router.get("/section-fill-stats")
def section_fill_stats(
    n: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Owner-only (ADR-035 §5): of the last N MD-authored cases, what fraction
    filled each thoroughness/optional section. Lets us see whether pairing
    Expected with Required actually lifts coverage. Content sections are read
    from the expected_response blob; the two Should-do "Nothing to add"
    declarations are read from their dedicated columns, and the "When it
    depends" one from the blob (it has no column)."""
    if not is_owner(current_user):
        raise HTTPException(status_code=403, detail="Owner only")
    n = max(1, min(n, 500))
    rows = (
        db.query(EvalCase)
        .filter(EvalCase.ground_truth_source == GROUND_TRUTH_SOURCE)
        .order_by(EvalCase.created_at.desc())
        .limit(n)
        .all()
    )
    total = len(rows)

    def nonempty(x) -> bool:
        return isinstance(x, list) and len(x) > 0

    keys = [
        "should_do_investigations", "should_do_treatments",
        "nothing_to_add_investigations", "nothing_to_add_treatments", "nothing_to_add_situational",
        "escalation_not_needed",
        "required_monitoring", "situational", "complications",
        "monitoring_non_required", "escalation", "about_this_case",
    ]
    counts = {k: 0 for k in keys}
    for row in rows:
        e = _safe_load(row.expected_response)
        inv = e.get("required_investigations") or {}
        tx = e.get("required_treatments") or {}
        mon = e.get("required_monitoring") or {}
        if nonempty(inv.get("expected")):
            counts["should_do_investigations"] += 1
        if nonempty(tx.get("expected")):
            counts["should_do_treatments"] += 1
        if row.expected_investigations_none_declared:
            counts["nothing_to_add_investigations"] += 1
        if row.expected_treatments_none_declared:
            counts["nothing_to_add_treatments"] += 1
        if e.get("situational_none_declared"):
            counts["nothing_to_add_situational"] += 1
        if e.get("escalation_none_declared"):
            counts["escalation_not_needed"] += 1
        if nonempty(mon.get("required_elements")):
            counts["required_monitoring"] += 1
        if nonempty(mon.get("expected_elements")):
            counts["monitoring_non_required"] += 1
        if nonempty(inv.get("situational")) or nonempty(tx.get("situational")):
            counts["situational"] += 1
        if nonempty(e.get("complications")):
            counts["complications"] += 1
        if nonempty(e.get("escalation_triggers")):
            counts["escalation"] += 1
        if (e.get("what_this_evaluates") or "").strip() or (e.get("query_scope") or "").strip():
            counts["about_this_case"] += 1

    def pct(c: int) -> float:
        return round(100 * c / total, 1) if total else 0.0

    return {
        "n_requested": n,
        "n_cases": total,
        "sections": {k: {"count": counts[k], "pct": pct(counts[k])} for k in keys},
    }


@router.get("/{case_id}")
def get_eval_case(
    case_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Full eval case for the read-only detail view. Readable by its author
    or the owner only (A3/ADR-031)."""
    row = db.query(EvalCase).filter_by(id=case_id).first()
    if not row:
        raise HTTPException(status_code=404, detail=f"Eval case {case_id} not found")
    if row.author_user_id != current_user.id and not is_owner(current_user):
        raise HTTPException(status_code=403, detail="You can only view your own cases")

    expected = _safe_load(row.expected_response)
    cids = _safe_load(row.condition_ids) if row.condition_ids else []
    cids = cids if isinstance(cids, list) else []
    name_map = {
        c.id: c.name
        for c in db.query(Condition.id, Condition.name).filter(Condition.id.in_(cids)).all()
    } if cids else {}
    conditions = [{"id": c, "name": name_map[c]} for c in cids if c in name_map]

    return {
        "id": row.id,
        "query": row.query,
        "condition_ids": cids,
        "conditions": conditions,
        "ground_truth_source": row.ground_truth_source,
        "source": row.source,
        "dataset_version": row.dataset_version,
        "query_scope": row.query_scope,
        "is_validated": row.is_validated,
        "guideline_provenance": row.guideline_provenance,
        "submitted_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        "author_user_id": row.author_user_id,
        "expected_response": expected,
    }
