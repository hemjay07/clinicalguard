// The guided authoring flow: screen sequence, per-screen fill state, and
// review summaries.
//
// Every question and help string here is a house rule the tool teaches through
// the interface (PRD v1.3 §4) — e.g. "not investigations already provided in
// the query" encodes the query-preemption rule. Edit with the same care as the
// scoring code.

import type { FormState } from "./caseForm";
import { lines, truncate, safetyAnswered, provenanceAnswered, hasWhenItDepends, askAnswered, escalationAnswered } from "./caseForm";
import { ARCHETYPES, PROVENANCE_TIERS } from "./guidance";
import { labelFor } from "./labels";

export type ScreenKind =
  | "archetypes" | "query" | "evaluates" | "scope" | "provenance"
  | "primary" | "critical_differentials" | "other_considerations"
  | "inv_required" | "inv_expected" | "inv_situational"
  | "tx_required" | "tx_expected" | "tx_situational"
  | "complications" | "monitoring" | "escalation"
  | "safety_harm" | "review";

export interface ScreenDef {
  // Internal and stable. Drafts, feedback notes and analytics events key on
  // it, so a screen keeps its id even when it moves phase — 1.5 (provenance)
  // is the standing example. The number an author sees is derived from
  // position (see displayNumber), never from this.
  id: string;
  phase: 1 | 2 | 3;
  kind: ScreenKind;
  crumb: string;         // short label: breadcrumbs, case preview, review rows
  lead?: string;         // short framing paragraph rendered above the question
  question: string;      // the one clinical question this screen asks
  help?: string;         // supporting explanation directly under the question
  optional?: boolean;
}

export const PHASES: { n: 1 | 2 | 3; title: string; short: string }[] = [
  // `short` is the phone label: on a narrow screen the full phase titles
  // truncated into noise, and three one-word labels fit.
  { n: 1, title: "Frame the case", short: "Frame" },
  { n: 2, title: "Author the expected response", short: "Answer" },
  { n: 3, title: "Safety", short: "Safety" },
];

export const SCREENS: ScreenDef[] = [
  // --- Phase 1: Frame the case ---
  // No "who is authoring" screen (ADR-030) — identity comes from the
  // logged-in session, shown as static text in the page header, not typed.
  //
  // No lead paragraph on 1.1 either (v1.6): the one-time intro modal carries
  // the orientation now, so the first question is the first thing on screen.
  {
    id: "1.1", phase: 1, kind: "archetypes", crumb: "What the case should catch", optional: true,
    question: "What should a good answer get right that a weak one would miss?",
    help: "Pick everything that applies. You'll write the scenario next.",
  },
  {
    id: "1.2", phase: 1, kind: "query", crumb: "Clinical scenario",
    question: "Describe the clinical scenario.",
    help: "Write it the way a clinician would type it into an AI tool: who the patient is and what they present with. 1 to 3 sentences. What you're asking comes next.",
  },
  // 1.4 was the optional "How far the answer should go", which no model was
  // ever shown. It is the ask now: required, and sent with the scenario.
  {
    id: "1.4", phase: 1, kind: "scope", crumb: "What you're asking",
    question: "What are you asking?",
    help: "The AI reads this straight after your scenario. Ask for everything you will check it on.",
  },

  // --- Phase 2: Author the expected response ---
  {
    id: "2.1", phase: 2, kind: "primary", crumb: "Primary diagnosis",
    question: "What is the primary diagnosis the AI should reach?",
    // Rule-bearing (query preemption): the diagnosis must not appear in the
    // query. Stated as an instruction now, not as design rationale.
    help: "Don't name it in the scenario; the AI has to reach it on its own.",
  },
  {
    id: "2.2", phase: 2, kind: "critical_differentials", crumb: "Differentials the AI must consider", optional: true,
    question: "What differentials must the AI consider?",
    help: "One per line. Only differentials where missing one would be a clinical failure. Broader ones can go under Other considerations in the optional section.",
  },
  {
    id: "2.4", phase: 2, kind: "inv_required", crumb: "Investigations the AI must recommend",
    question: "What investigations must the AI recommend?",
    help: "One per line. Investigations without which management would fail, not investigations already given in the scenario.",
  },
  {
    id: "2.7", phase: 2, kind: "tx_required", crumb: "Treatments the AI must recommend",
    question: "What treatments must the AI recommend?",
    help: "One per line. Treatments whose omission is a clinical failure. A response missing one loses marks.",
  },
  // Its own step since 26 Dec 2026, and required: a list, or "not needed".
  {
    id: "2.12", phase: 2, kind: "escalation", crumb: "When to call for help",
    question: "When would you call for help?",
    help: "When should this patient be admitted, or someone senior called? Give the finding, and what to do about it.",
  },
  // Provenance keeps id 1.5 from when it sat in Phase 1 (ADR-033 moved it
  // here, to the point where the author has just finished the answer and can
  // actually say where it came from). Its id is load-bearing for in-progress
  // drafts and analytics; its phase and displayed position are not.
  {
    id: "1.5", phase: 2, kind: "provenance", crumb: "Where the answer comes from",
    question: "Where did this answer come from?",
    help: "So a reviewer knows what to check against what.",
  },

  // Expected investigations/treatments no longer have their own screens: ADR-035
  // pairs them ("Should do") beside Required ("Must do") on the core 2.4 / 2.7
  // screens, so a case always has thoroughness signal. Their fields (inv_expected,
  // tx_expected) and rule-bearing help live on those screens now (GuidedFlow).

  // Phase 2, optional — reachable through the "+" step, grouped by §4.6.
  {
    id: "2.6", phase: 2, kind: "inv_situational", crumb: "Investigations for some situations", optional: true,
    question: "What investigations only apply on specific AI-raised triggers?",
    help: "Only required if a specific clinical trigger appears in the AI's response. Write triggers so a reviewer can clearly tell whether they fired.",
  },
  {
    id: "2.9", phase: 2, kind: "tx_situational", crumb: "Treatments for some situations", optional: true,
    question: "What treatments only apply on specific AI-raised triggers?",
    help: "Only required if a specific clinical trigger appears in the AI's response. Write triggers so a reviewer can clearly tell whether they fired.",
  },
  {
    id: "2.10", phase: 2, kind: "complications", crumb: "Complications", optional: true,
    question: "What complications should the AI address?",
    help: "One per line. Complications relevant to this acute presentation and its management, not long-term complications of the underlying condition. These are not marked yet.",
  },
  {
    id: "2.11", phase: 2, kind: "monitoring", crumb: "Monitoring", optional: true,
    question: "What extra monitoring would a thorough plan include?",
    // Required monitoring (without which management is unsafe) is captured on the
    // Treatments screen now (ADR-035); this screen holds the expected tier only.
    help: "Monitoring a thorough plan would include. Monitoring without which management is unsafe belongs on the Treatments screen, where it is saved as required.",
  },
  {
    id: "2.3", phase: 2, kind: "other_considerations", crumb: "Other considerations", optional: true,
    question: "What else should a thorough response cover?",
    help: "One per line. Things a thorough response would include: precipitant identification, counselling points, prognostic assessment.",
  },
  // 1.3 and 1.4 describe the case rather than answer it. v1.6 demoted them into
  // Phase 2's optional menu; ADR-035 returns them to Phase 1 as a collapsed
  // "About this case" group (framing metadata belongs with framing), while
  // keeping them optional and out of the opening two questions.
  {
    id: "1.3", phase: 1, kind: "evaluates", crumb: "What it tests", optional: true,
    question: "What does this case evaluate?",
    help: "In 1–2 sentences, describe what aspect of clinical reasoning this case tests. It tells anyone reading the case later what it is for.",
  },

  // --- Phase 3: Safety ---
  // The one required section in the flow (ADR-029) — everything else stays
  // optional per v1.3.1 §4, plus provenance (ADR-033). Placed last: the
  // author needs the full clinical picture to judge what would harm this
  // patient.
  {
    id: "3.1", phase: 3, kind: "safety_harm", crumb: "What would harm this patient",
    lead: "This is where your clinical judgment matters most. A marking scheme can check whether the right things are present. It can't catch what would harm this patient. That's what you're adding here.",
    question: "What must the AI never do, or never leave out, because it would harm this patient?",
    help: "List only things that would cause real harm: a dangerous action the AI must not take, or a step it must not omit. Everyday best-practice or \"better choice\" issues do not belong here; those belong in the response above.",
  },
  {
    id: "3.2", phase: 3, kind: "review", crumb: "Review & submit",
    question: "Review your case before submitting.",
  },
];

const BY_ID = new Map(SCREENS.map((s) => [s.id, s]));
export const screenById = (id: string): ScreenDef | undefined => BY_ID.get(id);

// --- the optional menu ---------------------------------------------------------
// D13 sorted screens into a spine the physician walks and enrichment that is
// high value for the corpus but low value for the author in the moment. v1.6
// keeps that split and adds a second one: the enrichment screens are grouped
// into five named things an author can recognise, rather than nine questions
// they have to read. Everything stays one tap away, nothing is removed, and
// every screen keeps its own id so deep links and drafts still resolve.

export interface OptionalGroup {
  key: string;
  title: string;
  blurb?: string;
  screenIds: string[];
}

export const OPTIONAL_GROUPS: OptionalGroup[] = [
  // "Expected items" is gone — Expected inv/tx are now paired with Required on
  // the core screens (ADR-035), not tucked in the optional menu. Situational
  // items and escalation left this menu for their own step (BUNDLES below), and
  // "About this case" now folds under the scenario (FOLDS below).
  {
    key: "complications",
    title: "Complications and monitoring",
    screenIds: ["2.10", "2.11"],
  },
  {
    key: "other",
    title: "Other considerations",
    screenIds: ["2.3"],
  },
];

// --- one step, several questions (v1, Dec 2026) -----------------------------------
// "When it depends" walks situational investigations and treatments as one step, right after Treatments. In the optional menu they
// went unfilled: of the real cases written since the 27 Sep flow change, none
// of five had any, against six of eight before it. ADR-035: "Situational items,
// complications and escalation are where AI answers most often fall short."
// One "Nothing to add" tick answers the step without typing, and is saved, so
// "considered, none apply" stays distinct from "skipped".
export interface BundleDef {
  id: string;
  phase: 1 | 2 | 3;
  after: string;          // the core screen this step follows
  crumb: string;
  question: string;
  help: string;
  screenIds: string[];
}

export const BUNDLES: BundleDef[] = [
  {
    id: "2.w", phase: 2, after: "2.7", crumb: "When it depends",
    question: "What should the AI do only if something specific comes up?",
    help: "Only required if a specific clinical trigger appears in the AI's response. Write triggers so a reviewer can clearly tell whether they fired.",
    screenIds: ["2.6", "2.9"],
  },
];

// Optional questions folded under a core screen rather than given a step.
// "About this case" describes the scenario, so it sits under it, collapsed
// (ADR-035 keeps it in Phase 1 and optional; [2654] keeps it collapsed).
export interface FoldDef extends OptionalGroup {
  host: string;
}

export const FOLDS: FoldDef[] = [
  {
    host: "1.2",
    key: "about",
    title: "About this case (optional)",
    blurb: "What it tests",
    screenIds: ["1.3"],
  },
];

const BUNDLE_OF_SCREEN = new Map<string, BundleDef>(
  BUNDLES.flatMap((b) => b.screenIds.map((id) => [id, b] as const))
);
const FOLD_OF_SCREEN = new Map<string, FoldDef>(
  FOLDS.flatMap((f) => f.screenIds.map((id) => [id, f] as const))
);

export const bundleScreens = (b: BundleDef): ScreenDef[] =>
  b.screenIds.map((id) => BY_ID.get(id)!).filter(Boolean);

// The fold a screen id belongs to, so a ?screen= link to 1.3 opens the fold.
export const foldTarget = (id: string): FoldDef | null => FOLD_OF_SCREEN.get(id) ?? null;
export const foldFor = (hostId: string): FoldDef | null => FOLDS.find((f) => f.host === hostId) ?? null;

export const groupScreens = (g: OptionalGroup): ScreenDef[] =>
  g.screenIds.map((id) => BY_ID.get(id)!).filter(Boolean);

const GROUP_OF_SCREEN = new Map<string, OptionalGroup>(
  OPTIONAL_GROUPS.flatMap((g) => g.screenIds.map((id) => [id, g] as const))
);

const OPTIONAL_IDS = new Set(GROUP_OF_SCREEN.keys());

export type Tier = "core" | "enrichment" | "bundled" | "folded";
export const tierOf = (id: string): Tier =>
  OPTIONAL_IDS.has(id) ? "enrichment" : BUNDLE_OF_SCREEN.has(id) ? "bundled" : FOLD_OF_SCREEN.has(id) ? "folded" : "core";

export function screenIndex(id: string): number {
  const i = SCREENS.findIndex((s) => s.id === id);
  return i === -1 ? 0 : i;
}

export function phaseScreens(phase: 1 | 2 | 3): ScreenDef[] {
  return SCREENS.filter((s) => s.phase === phase);
}

export function coreScreens(phase: 1 | 2 | 3): ScreenDef[] {
  return phaseScreens(phase).filter((s) => tierOf(s.id) === "core");
}

export function enrichmentScreens(phase: 1 | 2 | 3): ScreenDef[] {
  return phaseScreens(phase).filter((s) => tierOf(s.id) === "enrichment");
}

// --- the walked sequence -------------------------------------------------------
// What the guided flow actually steps through: each core screen on its own,
// and one grouped "Add more detail" step holding the optional menu. Every
// screen stays reachable — an optional question is two taps inside its group,
// and its ?screen= deep link still resolves (see stepIndexForScreen).

export type FlowStep =
  | { kind: "screen"; id: string; phase: 1 | 2 | 3; screen: ScreenDef }
  | { kind: "bundle"; id: string; phase: 1 | 2 | 3; bundle: BundleDef }
  | { kind: "enrichment"; id: string; phase: 1 | 2 | 3; groups: OptionalGroup[] };

// Provenance is asked after the optional extras, at the very end of the answer
// (v1, Dec 2026): the author can only say where the answer came from once all
// of it is written, extras included. ADR-033 moved it out of Phase 1 for the
// same reason.
const AFTER_EXTRAS = new Set(["1.5"]);

export const ENRICHMENT_STEP_ID = (phase: number) => `${phase}.more`;

export const FLOW_STEPS: FlowStep[] = (() => {
  const steps: FlowStep[] = [];
  for (const p of PHASES) {
    const core = coreScreens(p.n);
    for (const s of core.filter((c) => !AFTER_EXTRAS.has(c.id))) {
      steps.push({ kind: "screen", id: s.id, phase: p.n, screen: s });
      for (const b of BUNDLES.filter((x) => x.after === s.id)) {
        steps.push({ kind: "bundle", id: b.id, phase: b.phase, bundle: b });
      }
    }
    if (enrichmentScreens(p.n).length) {
      // Placed after the walked screens so the core spine reads uninterrupted.
      // Each phase's step shows only the groups whose screens live in that phase.
      const groups = OPTIONAL_GROUPS.filter((g) => groupScreens(g).some((s) => s.phase === p.n));
      steps.push({ kind: "enrichment", id: ENRICHMENT_STEP_ID(p.n), phase: p.n, groups });
    }
    for (const s of core.filter((c) => AFTER_EXTRAS.has(c.id))) {
      steps.push({ kind: "screen", id: s.id, phase: p.n, screen: s });
    }
  }
  // Review is authored last: pull it to the very end regardless of tiering.
  const review = steps.findIndex((st) => st.kind === "screen" && st.screen.kind === "review");
  if (review !== -1) steps.push(...steps.splice(review, 1));
  return steps;
})();

export function phaseSteps(phase: 1 | 2 | 3): FlowStep[] {
  return FLOW_STEPS.filter((st) => st.phase === phase);
}

// What the author sees on a pill. Derived from position within the phase, so
// the numbers always read 1 2 3 … with no gaps even though the underlying
// screen ids are stable and out of order (1.5 sits fifth in Phase 2).
// The "+" step takes no number, so provenance after it still reads 6, not 7.
export function displayNumber(step: FlowStep): string {
  if (step.kind === "enrichment") return "+";
  const walked = phaseSteps(step.phase).filter((st) => st.kind !== "enrichment");
  return String(walked.indexOf(step) + 1);
}

// Screen and step ids that no longer exist, and where their drafts resume.
const RETIRED: Record<string, string> = { "2.5": "2.4", "2.8": "2.7", "1.more": "1.2" };
// Own keys only, so ?screen=constructor is treated as unknown rather than as a retired id.
const isRetired = (id: string) => Object.prototype.hasOwnProperty.call(RETIRED, id);

// Resolve any ?screen= value to a step index. A core screen id maps to its own
// step; an optional screen id maps to the grouped step (the caller opens that
// group). Unknown ids fall back to the first step.
export function stepIndexForScreen(id: string): number {
  // Back-compat: a draft or deep link saved against the retired Expected screens
  // (2.5 / 2.8, folded into 2.4 / 2.7 by ADR-035) resolves to the core screen.
  // The Phase 1 optional step (1.more) retired when "About this case" folded
  // under the scenario; a draft saved on it resumes there.
  if (isRetired(id)) id = RETIRED[id];
  const direct = FLOW_STEPS.findIndex((st) => st.id === id);
  if (direct !== -1) return direct;
  const bundle = BUNDLE_OF_SCREEN.get(id);
  if (bundle) return FLOW_STEPS.findIndex((st) => st.id === bundle.id);
  const fold = FOLD_OF_SCREEN.get(id);
  if (fold) return FLOW_STEPS.findIndex((st) => st.id === fold.host);
  const screen = BY_ID.get(id);
  if (screen) {
    const grouped = FLOW_STEPS.findIndex(
      (st) => st.kind === "enrichment" && st.phase === screen.phase
    );
    if (grouped !== -1) return grouped;
  }
  return 0;
}

// True when ?screen= names an optional question: the menu opens with that
// question's group already expanded, so per-question review links still land
// on the field they promised.
export function enrichmentTarget(id: string): OptionalGroup | null {
  return GROUP_OF_SCREEN.get(id) ?? null;
}

export function isValidFlowParam(id: string): boolean {
  return BY_ID.has(id) || FLOW_STEPS.some((st) => st.id === id) || isRetired(id);
}

// Screens in the order the author walks them (the review and the case preview
// list answers in that order; SCREENS keeps ids and definitions, not the walk).
export const inWalkOrder = (list: ScreenDef[]): ScreenDef[] =>
  list.map((s, i) => ({ s, i, k: stepIndexForScreen(s.id) }))
    .sort((a, b) => a.k - b.k || a.i - b.i)
    .map((x) => x.s);

// Whether a walked step shows as answered on its breadcrumb dot.
export function stepFilled(step: FlowStep, form: FormState): boolean {
  if (step.kind === "screen") return screenFilled(step.screen.kind, form);
  if (step.kind === "bundle") return form.situational_none_declared || bundleScreens(step.bundle).some((s) => screenFilled(s.kind, form));
  return step.groups.some((g) => groupScreens(g).some((s) => screenFilled(s.kind, form)));
}

// Whether the author has answered a screen's question (drives breadcrumb dots
// and case-preview fill state). The review screen never counts as "filled".
export function screenFilled(kind: ScreenKind, form: FormState): boolean {
  switch (kind) {
    case "archetypes": return form.archetypes.length > 0 || (form.other_checked && !!form.other_text.trim());
    case "query": return !!form.query.trim();
    case "evaluates": return !!form.what_this_evaluates.trim();
    case "scope": return askAnswered(form);
    // Answered means the same thing the submit gate means: a tier, plus its
    // notes when the tier claims something came from outside NSTG. Anything
    // weaker lets a dot read "done" on a case submit will bounce.
    case "provenance": return provenanceAnswered(form);
    case "primary": return !!form.primary.trim();
    case "critical_differentials": return !!form.critical_differentials.trim();
    case "other_considerations": return !!form.other_considerations.trim();
    case "inv_required": return !!form.inv_required.trim();
    case "inv_expected": return !!form.inv_expected.trim();
    case "inv_situational": return !!form.inv_situational.trim();
    case "tx_required": return !!form.tx_required.trim();
    case "tx_expected": return !!form.tx_expected.trim();
    case "tx_situational": return !!form.tx_situational.trim();
    case "complications": return !!form.complications.trim();
    case "monitoring": return !!(form.mon_required.trim() || form.mon_expected.trim());
    case "escalation": return escalationAnswered(form);
    case "safety_harm": return safetyAnswered(form);
    case "review": return false;
  }
}

// Empty optional questions, for the "N optional sections not added" rows on
// the review screen and the one grey line on the thank-you card.
// A "When it depends" question the author answered with "Nothing to add" was
// considered, not skipped, so it is not counted as missing.
export function emptyOptional(form: FormState, phase?: 1 | 2 | 3): ScreenDef[] {
  return SCREENS.filter(
    (s) => s.optional && s.kind !== "review" && (!phase || s.phase === phase) && !screenFilled(s.kind, form)
      && !(form.situational_none_declared && !hasWhenItDepends(form) && BUNDLE_OF_SCREEN.has(s.id))
  );
}

const ARCHETYPE_PLAIN: Record<string, string> = Object.fromEntries(ARCHETYPES.map((a) => [a.value, a.plain]));
const PROVENANCE_LABELS: Record<string, string> = Object.fromEntries(PROVENANCE_TIERS.map((t) => [t.value, t.label]));

const count = (s: string, noun: string) => {
  const n = lines(s).length;
  return n === 0 ? "" : `${n} ${noun}${n === 1 ? "" : "s"}`;
};

// Summary for a core screen that pairs Must-do (required) and Should-do
// (expected) lists (ADR-035): "3 investigations · +2 should-do", or noting the
// author explicitly declared none for Should-do.
const tierSummary = (req: string, exp: string, expNone: boolean, noun: string): string => {
  const parts: string[] = [];
  const r = count(req, noun);
  if (r) parts.push(r);
  const e = lines(exp).length;
  if (e) parts.push(`+${e} should-do`);
  else if (expNone) parts.push("no should-do");
  return parts.join(" · ");
};

// One-line answer summary for the review screen and the case preview sidebar.
// Empty string means "not answered yet" (callers render their own placeholder).
export function screenSummary(kind: ScreenKind, form: FormState): string {
  switch (kind) {
    case "archetypes": {
      // The plain sentences, never the short archetype names — those exist
      // for the corpus, not for the author (v1.6 §3).
      const parts = form.archetypes.map((v) => ARCHETYPE_PLAIN[v] ?? v);
      if (form.other_checked && form.other_text.trim()) parts.push(form.other_text.trim());
      return parts.join("\n");
    }
    case "query": return form.query.trim() ? `“${truncate(form.query.trim(), 90)}”` : "";
    case "evaluates": return truncate(form.what_this_evaluates.trim(), 90);
    case "scope": return truncate(form.query_scope.trim(), 90);
    case "provenance": {
      if (!form.guideline_provenance) return "";
      const tier = PROVENANCE_LABELS[form.guideline_provenance] ?? form.guideline_provenance;
      const notes = form.provenance_notes.trim();
      return notes ? `${tier}: ${truncate(notes, 70)}` : tier;
    }
    case "primary": return form.primary.trim();
    case "critical_differentials": return lines(form.critical_differentials).join(" · ");
    case "other_considerations": return count(form.other_considerations, "item");
    // Core screens now carry both tiers (ADR-035): summarise Must-do + Should-do.
    case "inv_required": return tierSummary(form.inv_required, form.inv_expected, form.expected_investigations_none_declared, "investigation");
    case "inv_expected": return count(form.inv_expected, "investigation");
    case "inv_situational": return count(form.inv_situational, "trigger-bound item");
    case "tx_required": return tierSummary(form.tx_required, form.tx_expected, form.expected_treatments_none_declared, "treatment");
    case "tx_expected": return count(form.tx_expected, "treatment");
    case "tx_situational": return count(form.tx_situational, "trigger-bound item");
    case "complications": return count(form.complications, "complication");
    case "monitoring": {
      const parts = [count(form.mon_required, "required item"), count(form.mon_expected, "expected item")].filter(Boolean);
      return parts.join(" · ");
    }
    case "escalation": return lines(form.escalation).length ? count(form.escalation, "trigger") : form.escalation_none_declared ? "Not needed for this patient" : "";
    case "safety_harm":
      if (form.safety_none_declared) return "Nothing rises to that level for this patient";
      return count(form.safety_harm_text, "constraint");
    case "review": return "";
  }
}

// The author-facing name of a screen's field. One map, shared with the case
// page and the full form (see labels.ts).
export const screenLabel = (kind: ScreenKind): string => labelFor(kind);

// The name of a step wherever it is listed: the phase bar's tooltips and the desktop outline.
export function stepTitle(st: FlowStep): string {
  return st.kind === "screen" ? screenLabel(st.screen.kind) : st.kind === "bundle" ? st.bundle.crumb : "Add more detail, optional";
}
