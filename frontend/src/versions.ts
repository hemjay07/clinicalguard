// Two versions of one case: the server's and this browser's. The rule is that
// the form never deletes or overwrites a doctor's words by itself. What can be
// merged without losing anything is merged; otherwise both are kept and the
// doctor chooses.

import { EMPTY, fromExpectedResponse, isBlank, mergeDraft, normaliseForm } from "./caseForm";
import type { FormState } from "./caseForm";
import type { EvalCaseDetail } from "./types";

// A note typed into the old optional box is not a question to the AI. It is set
// aside, still shown and saved, and the ask starts empty.
function setAsideOldNote(f: FormState): FormState {
  return f.query_scope.trim() ? { ...f, earlier_note: f.query_scope, query_scope: "" } : f;
}

// A stored draft brought up to today's shape. Drafts from before the two
// required questions have no escalation_none_declared key.
export function tidy(stored: object): FormState {
  const f = { ...EMPTY, ...stored } as FormState & { esc_required?: string; esc_expected?: string };
  // Drafts saved before v1.3.1 carried tiered escalation, merge into the flat field.
  if (!f.escalation && (f.esc_required || f.esc_expected)) {
    f.escalation = [f.esc_required, f.esc_expected].filter(Boolean).join("\n");
  }
  return normaliseForm("escalation_none_declared" in stored ? f : setAsideOldNote(f));
}

// A submitted case as the edit form opens it. Cases from before the new form
// have no "ask" key.
export function caseAsForm(detail: EvalCaseDetail): FormState {
  const f = fromExpectedResponse(detail);
  return normaliseForm("ask" in (detail.expected_response ?? {}) ? f : setAsideOldNote(f));
}

export function sameForm(a: FormState, b: FormState): boolean {
  return (Object.keys(EMPTY) as (keyof FormState)[]).every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
}

const filled = (v: unknown): boolean =>
  typeof v === "string" ? !!v.trim() : Array.isArray(v) ? v.length > 0 : !!v;

// True when merging the typed fields over the other copy would replace words.
function clashes(under: FormState, typed: FormState): boolean {
  return (Object.keys(EMPTY) as (keyof FormState)[]).some(
    (k) => filled(under[k]) && filled(typed[k]) && JSON.stringify(under[k]) !== JSON.stringify(typed[k])
  );
}

// Both sets of words in one form, for when there is no server copy to ask about.
function joinForms(under: FormState, typed: FormState): FormState {
  const out = mergeDraft(under, typed) as unknown as Record<string, unknown>;
  for (const k of Object.keys(EMPTY) as (keyof FormState)[]) {
    const a = under[k], b = typed[k];
    if (k !== "guideline_provenance" && typeof a === "string" && typeof b === "string" && a.trim() && b.trim() && a !== b) {
      out[k] = `${a}\n${b}`;
    }
  }
  return normaliseForm(out as unknown as FormState);
}

export interface Buffered {
  state: object;
  base?: string | null;
  sent?: object[];
}

export interface Resolved {
  form: FormState;
  // The server version the form is built on (null: there is none).
  base: string | null;
  // A second version the doctor has to choose against, if any.
  other: FormState | null;
}

export function resolveDraft({ server, listFailed, buf, typed }: {
  server: { state: object; at: string } | null;
  listFailed: boolean;
  buf: Buffered | null;
  typed: FormState;
}): Resolved {
  const mine = buf ? tidy(buf.state) : null;
  const theirs = server ? tidy(server.state) : null;
  let form = mine ?? { ...EMPTY };
  let base: string | null = server ? server.at : listFailed ? buf?.base ?? null : null;
  let other: FormState | null = null;

  if (theirs) {
    if (!mine || sameForm(mine, theirs)) form = theirs;
    else {
      // This browser's copy is simply newer when the server still holds the
      // version it was typed over, or one of the saves it sent.
      const newer = buf!.base === server!.at || !!buf!.sent?.some((s) => sameForm(tidy(s), theirs));
      if (!newer) other = theirs;
    }
  }

  if (!isBlank(typed)) {
    if (!clashes(form, typed)) form = normaliseForm(mergeDraft(form, typed));
    // Unless the form is exactly the server's copy, there is nowhere else the
    // words underneath are safe, so both go into the form.
    else if (other || !theirs || !sameForm(form, theirs)) form = joinForms(form, typed);
    else {
      other = form;
      form = normaliseForm(mergeDraft(form, typed));
    }
  }
  return { form, base, other };
}
