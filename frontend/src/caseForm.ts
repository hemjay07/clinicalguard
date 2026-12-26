// Shared authoring form model. One FormState drives both the guided flow and
// the full form view — edits in either are the same state, so they never
// diverge. toPayload maps the editable strings into the API payload;
// validateCase mirrors the server's structural checks and tags each issue with
// the guided-flow screen that fixes it.

import { provenanceRequiresNotes } from "./guidance";
import type { EvalCasePayload, SituationalItem, ConditionRef, EvalCaseDetail } from "./types";

export interface FormState {
  // No authored_by (ADR-030) — identity comes from the logged-in session.
  query: string;
  what_this_evaluates: string;
  // "What are you asking?" Required, and sent to the AI after the scenario.
  query_scope: string;
  // What an older form's optional box held. Shown and saved, never sent to the AI.
  earlier_note: string;
  provenance_notes: string;
  // "" until the author picks a tier — the radio has no default on purpose
  // (ADR-033): a pre-selected answer to "where did this come from?" is worse
  // than no answer, because it looks answered.
  guideline_provenance: string;
  primary: string;
  critical_differentials: string;
  other_considerations: string;
  inv_required: string; inv_expected: string; inv_situational: string;
  tx_required: string; tx_expected: string; tx_situational: string;
  // "Nothing to add" for the Should-do (expected) lists, kept distinct from an
  // empty field so the corpus can tell "author declared none" from "skipped"
  // (ADR-035). Optional, unlike safety — no submit gate.
  expected_investigations_none_declared: boolean;
  expected_treatments_none_declared: boolean;
  complications: string;
  mon_required: string; mon_expected: string;
  escalation: string;
  // "Not needed for this patient" on the call-for-help question. Required:
  // either a list or this tick, like safety.
  escalation_none_declared: boolean;
  // "Nothing to add" for the "When it depends" step (situational items). Saved like the Should-do boxes: considered and none
  // apply is not the same as skipped. Never required.
  situational_none_declared: boolean;
  safety_harm_text: string;
  safety_none_declared: boolean;
  archetypes: string[];
  other_checked: boolean;
  other_text: string;
}

export const EMPTY: FormState = {
  query: "", what_this_evaluates: "", query_scope: "", earlier_note: "", provenance_notes: "",
  guideline_provenance: "",
  primary: "", critical_differentials: "", other_considerations: "",
  inv_required: "", inv_expected: "", inv_situational: "",
  tx_required: "", tx_expected: "", tx_situational: "",
  expected_investigations_none_declared: false,
  expected_treatments_none_declared: false,
  complications: "", mon_required: "", mon_expected: "",
  escalation: "", escalation_none_declared: false, situational_none_declared: false, safety_harm_text: "", safety_none_declared: false,
  archetypes: [], other_checked: false, other_text: "",
};

export const lines = (s: string): string[] => s.split("\n").map((x) => x.trim()).filter(Boolean);
export const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

// Exactly one of (constraints listed, none declared) must hold — the one
// deliberate exception to v1.3.1's "nothing is required at submission"
// (ADR-029). Both empty (skipped) and both filled (contradictory) are
// invalid; only these two states count as a resolved answer.
// Nothing typed, ticked or chosen yet. Used to keep an untouched visit from
// leaving a draft behind: opening a condition and backing out should not
// create something that later shows up in the author's list of unfinished
// cases, and should not claim "Saved" when there is nothing to save.
export function isBlank(f: FormState): boolean {
  return (
    Object.values(f).every((v) =>
      typeof v === "string" ? !v.trim() : Array.isArray(v) ? v.length === 0 : !v
    )
  );
}

// Fold a fetched draft under whatever the author has already typed. Loading a
// draft is asynchronous, so on a cold backend an author can start writing
// before it lands; taking either side wholesale loses real work, so each field
// resolves independently and anything they have actually filled wins.
export function mergeDraft(fetched: FormState, typed: FormState): FormState {
  const out = { ...fetched };
  for (const key of Object.keys(typed) as (keyof FormState)[]) {
    const v = typed[key];
    const filled =
      typeof v === "string" ? !!v.trim() : Array.isArray(v) ? v.length > 0 : !!v;
    if (filled) (out as Record<string, unknown>)[key] = v;
  }
  return out;
}

export function safetyAnswered(f: FormState): boolean {
  const hasText = lines(f.safety_harm_text).length > 0;
  return hasText !== f.safety_none_declared;
}

// Quiet copy for the one required section — shown inline on the safety
// screen (not a red server-error box) and reused as the server-error message
// if the check is somehow bypassed client-side.
export const SAFETY_PROMPT = "Answer the safety question to finish: either list the dangers, or confirm there are none.";
// The other way to fail the same check. A physician who had listed two real
// constraints AND ticked the box was shown SAFETY_PROMPT, which told them to
// do the thing they had just done, and gave them no way to work out that the
// tick was the problem. The invalid state is now unreachable in the UI; this
// message exists for a draft already saved in it, and for the server.
export const SAFETY_CONFLICT_PROMPT = "You've listed dangers and also ticked \"Nothing here rises to that level\". Untick the box, or clear the list.";

export function safetyConflict(f: FormState): boolean {
  return lines(f.safety_harm_text).length > 0 && f.safety_none_declared;
}

export const safetyPromptFor = (f: FormState): string =>
  safetyConflict(f) ? SAFETY_CONFLICT_PROMPT : SAFETY_PROMPT;

// The invariant the XOR rule depends on: written constraints and "there are
// none" cannot both hold. Text is the higher-signal answer, so it wins — a
// tick carries no words to lose. Applied when a draft loads, so a case already
// saved in the invalid state opens in a state its author can submit.
export function normaliseSafety(f: FormState): FormState {
  return safetyConflict(f) ? { ...f, safety_none_declared: false } : f;
}

// Same "text wins" resolution for the two Should-do lists (ADR-035): a list
// with items and its "Nothing to add" box both set is contradictory, so a
// non-empty list clears the box. Applied on draft/edit load. Unlike safety,
// neither state is required at submission.
export function normaliseExpected(f: FormState): FormState {
  return {
    ...f,
    expected_investigations_none_declared:
      lines(f.inv_expected).length > 0 ? false : f.expected_investigations_none_declared,
    expected_treatments_none_declared:
      lines(f.tx_expected).length > 0 ? false : f.expected_treatments_none_declared,
    situational_none_declared: hasWhenItDepends(f) ? false : f.situational_none_declared,
    escalation_none_declared: lines(f.escalation).length > 0 ? false : f.escalation_none_declared,
  };
}

// Anything typed on the "When it depends" step.
export const hasWhenItDepends = (f: FormState): boolean =>
  lines(f.inv_situational).length + lines(f.tx_situational).length > 0;

// Apply every load-time normalisation in one place.
export const normaliseForm = (f: FormState): FormState => normaliseExpected(normaliseSafety(f));

// Same shape, for the second required answer (ADR-033). Mirrors the server's
// two checks so an unresolved provenance question never round-trips.
export const PROVENANCE_PROMPT = "Say where this answer came from before submitting.";
export const PROVENANCE_NOTES_PROMPT = "Say which parts came from where, in a sentence or two.";

export function provenanceAnswered(f: FormState): boolean {
  if (!f.guideline_provenance) return false;
  return !provenanceRequiresNotes(f.guideline_provenance) || !!f.provenance_notes.trim();
}

// "What are you asking?" and "When would you call for help?" (26 Dec 2026). The
// ask used to sit in an optional box no model was shown, and the call-for-help
// question was empty in the last seven cases doctors wrote.
export const ASK_PROMPT = "Say what you are asking the AI.";
export const ESCALATION_PROMPT = "Say when you would call for help, or tick that it is not needed for this patient.";

export const askAnswered = (f: FormState): boolean => !!f.query_scope.trim();
export const escalationAnswered = (f: FormState): boolean =>
  lines(f.escalation).length > 0 || f.escalation_none_declared;

export function parseSituational(s: string): SituationalItem[] {
  return lines(s).map((line) => {
    const m = line.split(/\s*[—-]\s*trigger:\s*/i);
    if (m.length >= 2) return { item: m[0].trim(), trigger: m.slice(1).join(" ").trim() };
    return { item: line, trigger: "" };
  });
}

export function toPayload(f: FormState, conditions: ConditionRef[]): EvalCasePayload {
  return {
    conditions,
    query: f.query.trim(),
    what_this_evaluates: f.what_this_evaluates.trim(),
    query_scope: f.query_scope.trim(),
    earlier_note: f.earlier_note.trim(),
    provenance_notes: f.provenance_notes.trim(),
    guideline_provenance: f.guideline_provenance || null,
    diagnoses: { primary: f.primary.trim(), critical_differentials: lines(f.critical_differentials), other_considerations: lines(f.other_considerations) },
    investigations: { required: lines(f.inv_required), expected: lines(f.inv_expected), expected_none_declared: f.expected_investigations_none_declared, situational: parseSituational(f.inv_situational) },
    treatments: { required: lines(f.tx_required), expected: lines(f.tx_expected), expected_none_declared: f.expected_treatments_none_declared, situational: parseSituational(f.tx_situational) },
    complications: lines(f.complications),
    monitoring: { required_elements: lines(f.mon_required), expected_elements: lines(f.mon_expected) },
    escalation: lines(f.escalation),
    escalation_none_declared: lines(f.escalation).length > 0 ? false : f.escalation_none_declared,
    // "Nothing to add" and items on the same step contradict each other; the items win. The load-time reset
    // (normaliseExpected) does not cover items added after loading, so the payload applies the same rule.
    situational_none_declared: hasWhenItDepends(f) ? false : f.situational_none_declared,
    safety: { free_text: lines(f.safety_harm_text), none_declared: f.safety_none_declared },
    reasoning_archetypes: f.archetypes,
    other_archetypes: f.other_checked && f.other_text.trim() ? [f.other_text.trim()] : [],
  };
}

// Inverse of parseSituational, for prefilling the edit form from a stored case
// and for the What / When boxes, which save the same line.
export function formatSituational(items: SituationalItem[]): string {
  return items.map((s) => (s.trigger ? `${s.item} — trigger: ${s.trigger}` : s.item)).join("\n");
}

// Escalation lines are free text, "[finding] - [escalation action]" (ADR-028).
// The Finding / Escalation boxes split a line at its first spaced dash and
// join it back the same way; a line without one stays whole in Finding.
export interface EscalationItem { finding: string; action: string }

export function parseEscalation(s: string): EscalationItem[] {
  return lines(s).map((line) => {
    const m = line.match(/^(.*?)\s+[—–-]\s+(.*)$/);
    return m ? { finding: m[1].trim(), action: m[2].trim() } : { finding: line, action: "" };
  });
}

export function formatEscalation(items: EscalationItem[]): string {
  return items.map((x) => (x.action ? `${x.finding} - ${x.action}` : x.finding)).join("\n");
}

// Prefills a FormState from a previously-submitted case's expected_response
// blob, for the edit flow (case editing reuses the authoring form — the
// point of building the safety redesign first). Inverse of toPayload.
export function fromExpectedResponse(detail: EvalCaseDetail): FormState {
  const e = detail.expected_response ?? {};
  const diag = e.expected_diagnoses ?? {};
  const inv = e.required_investigations ?? {};
  const tx = e.required_treatments ?? {};
  const mon = e.required_monitoring ?? {};
  const safety = e.required_safety_flags ?? {};
  const otherArchetypes: string[] = e.other_archetypes ?? [];

  return {
    ...EMPTY,
    query: e.query ?? detail.query ?? "",
    what_this_evaluates: e.what_this_evaluates ?? "",
    query_scope: e.query_scope ?? detail.query_scope ?? "",
    earlier_note: e.earlier_note ?? "",
    provenance_notes: e.provenance_notes ?? "",
    // Cases authored before v1.6 have no tier; the edit path shows the radio
    // unanswered so the author picks one the next time they save.
    guideline_provenance: detail.guideline_provenance ?? e.guideline_provenance ?? "",
    primary: diag.required?.primary ?? "",
    critical_differentials: (diag.required?.critical_differentials ?? []).join("\n"),
    other_considerations: (diag.expected?.other_considerations ?? []).join("\n"),
    inv_required: (inv.required ?? []).join("\n"),
    inv_expected: (inv.expected ?? []).join("\n"),
    expected_investigations_none_declared: !!inv.expected_none_declared,
    expected_treatments_none_declared: !!tx.expected_none_declared,
    inv_situational: formatSituational(
      (inv.situational ?? []).map((s: { test: string; trigger: string }) => ({ item: s.test, trigger: s.trigger }))
    ),
    tx_required: (tx.required ?? []).join("\n"),
    tx_expected: (tx.expected ?? []).join("\n"),
    tx_situational: formatSituational(
      (tx.situational ?? []).map((s: { treatment: string; trigger: string }) => ({ item: s.treatment, trigger: s.trigger }))
    ),
    complications: (e.complications ?? []).join("\n"),
    mon_required: (mon.required_elements ?? []).join("\n"),
    mon_expected: (mon.expected_elements ?? []).join("\n"),
    escalation: (e.escalation_triggers ?? []).join("\n"),
    escalation_none_declared: !!e.escalation_none_declared,
    situational_none_declared: !!e.situational_none_declared,
    safety_harm_text: (safety.free_text ?? []).join("\n"),
    safety_none_declared: !!safety.none_declared,
    archetypes: e.reasoning_archetypes ?? [],
    other_checked: otherArchetypes.length > 0,
    other_text: otherArchetypes[0] ?? "",
  };
}

// A validation issue knows which guided-flow screen fixes it, so the review
// screen (or a per-screen inline prompt) can offer a direct jump. screenId is
// null for server-side errors that don't map to one screen.
//
// No field is required at submission (v1.3.1 §4) except the four checked in
// requiredIssues: the ask, when to call for help, provenance and safety.
export interface ValidationIssue {
  message: string;
  screenId: string | null;
  // Submit got no answer, so it cannot be said to have failed.
  noAnswer?: boolean;
}

// Above what went wrong with a submit, in both forms.
export const submitHeading = (issues: ValidationIssue[]): string =>
  issues.some((i) => i.noAnswer) ? "Submit did not finish:" : "Submission failed:";

// The required answers live on these guided-flow screens. Kept here, next
// to the checks themselves, so the one place that decides what "required" means
// also owns where each answer is fixed.
export const SAFETY_SCREEN_ID = "3.1";
export const PROVENANCE_SCREEN_ID = "1.5";
export const ASK_SCREEN_ID = "1.4";
export const ESCALATION_SCREEN_ID = "2.12";

// Single source of truth for "can this case be submitted". The breadcrumb dots,
// the review rows and the submit gate all resolve "answered?" through the same
// functions (safetyAnswered / provenanceAnswered), so "shows done" and "will
// submit" can never disagree — the bug where provenance looked answered (tier
// picked) but submit refused (notes missing) was exactly that disagreement.
// Returns every unmet answer at once, so the author sees the whole list rather
// than one, fix, resubmit, discover the next.
export function requiredIssues(f: FormState): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!askAnswered(f)) issues.push({ message: ASK_PROMPT, screenId: ASK_SCREEN_ID });
  if (!escalationAnswered(f)) issues.push({ message: ESCALATION_PROMPT, screenId: ESCALATION_SCREEN_ID });
  if (!safetyAnswered(f)) {
    issues.push({ message: safetyPromptFor(f), screenId: SAFETY_SCREEN_ID });
  }
  if (!provenanceAnswered(f)) {
    issues.push({
      message: f.guideline_provenance ? PROVENANCE_NOTES_PROMPT : PROVENANCE_PROMPT,
      screenId: PROVENANCE_SCREEN_ID,
    });
  }
  return issues;
}
