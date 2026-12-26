// Shared API types. Mirrors the JSON the FastAPI backend returns.

export interface ConditionCounts {
  findings: number;
  investigations: number;
  treatments: number;
  differentials: number;
  complications: number;
  safety_rules: number;
}

export interface ConditionListItem {
  id: number;
  name: string;
  counts: ConditionCounts;
}

export interface ConditionDetails {
  id: number;
  name: string;
  introduction: string | null;
  category: string | null;
  is_emergency: boolean;
  icd10_code: string | null;
  age_group: string | null;
  counts: ConditionCounts & { adverse_reactions: number };
  findings: { text: string; finding_type: string; subtype: string | null; severity_tier: string | null; is_required: boolean }[];
  investigations: { text: string; is_required: boolean }[];
  treatments: { treatment_type: string; drug_name: string | null; dose: string | null; route: string | null; duration: string | null; subtype: string | null; notes: string | null }[];
  differentials: { differential_condition: string; distinguishing_features: string | null }[];
  complications: { complication: string; severity: string | null; subtype: string | null }[];
  adverse_reactions: { reaction: string; severity: string | null }[];
  safety_rules: SafetyRule[];
  // True: the server held the treatment back. Missing: an answer from before this existed.
  treatment_taken_down?: boolean;
  investigations_taken_down?: boolean;
  // Why: the book's own page prints a doubtful dose. False: our copy did not match the book.
  dose_may_be_misprinted?: boolean;
  // Where the book has the text that is held back.
  book_pages?: string | null;
}

export interface SafetyRule {
  id: number;
  condition_id: number | null;
  condition_name?: string;
  description: string;
  source: string | null;
  is_universal?: boolean;
  is_active: boolean;
  is_verified: boolean;
}

// Deterministic structured source material from extract_skeleton (no LLM).
// The SourcePanel renders this shape directly.
export interface SourceMaterial {
  condition: { id: number; name: string; introduction: string | null; source_field: string };
  scoped_to_subtype: string | null;
  all_available_subtypes: string[];
  findings: { by_subtype: Record<string, string[]>; source_field: string };
  investigations_pool: { items: string[]; source_field: string };
  treatments_pool: { by_type: Record<string, string[]>; source_field: string };
  differentials_pool: { items: string[]; source_field: string };
  complications_pool: { items: string[]; source_field: string };
  safety_signals: {
    adverse_reactions_from_nstg: string[];
    verified_safety_rules: { rule_id: number; description: string; source: string | null }[];
    source_fields: string;
  };
  extraction_metadata: { generated_by: string; step: number; deterministic: boolean; llm_involved: boolean };
  // As in ConditionDetails.
  treatment_taken_down?: boolean;
  investigations_taken_down?: boolean;
  // Why: the book's own page prints a doubtful dose. False: our copy did not match the book.
  dose_may_be_misprinted?: boolean;
  // Where the book has the text that is held back.
  book_pages?: string | null;
}

export interface AuthUser {
  id: number;
  email: string | null;
  display_name: string;
  is_owner: boolean;
  cadre: string | null;
  cadre_other: string | null;
  contribute_opt_in: boolean;
}

// Must match CADRES in the backend auth router.
export const CADRES = [
  "House Officer (HO)",
  "Medical Officer",
  "Registrar",
  "Senior Registrar",
  "Consultant",
  "Other",
] as const;

export type DecompositionDecision = "keep_whole" | "split";

export interface DecompositionItem {
  id: number;
  text: string;
  source_note?: string;
}

export interface DecompositionItemGroup {
  case_label: string;
  clinical_query: string;
  items: DecompositionItem[];
}

export interface DecompositionItemsPayload {
  task_version: number;
  total_items: number;
  groups: DecompositionItemGroup[];
}

export interface DecompositionResponse {
  item_id: number;
  decision: DecompositionDecision;
  split_count: number | null;
  split_labels: string[] | null;
  reason: string;
  briefing_version: string;
  updated_at: string | null;
}

export interface EvalCaseListItem {
  id: number;
  case_id: string | null;
  condition_ids: number[];
  condition_names: string[];
  subtype: string | null;
  query: string;
  authored_by: string | null;
  ground_truth_source: string;
  submitted_at: string | null;
}

export interface EvalCaseDetail {
  id: number;
  query: string;
  condition_ids: number[];
  conditions: { id: number; name: string }[];
  ground_truth_source: string;
  source: string;
  dataset_version: string;
  query_scope: string | null;
  guideline_provenance: string | null;
  is_validated: boolean;
  submitted_at: string | null;
  updated_at: string | null;
  author_user_id: number | null;
  expected_response: any;
}

// --- authoring form payload ---

export interface SituationalItem {
  item: string;
  trigger: string;
}

export interface TierGroup {
  required: string[];
  expected: string[];
  // Distinguishes "author declared nothing to add" from "left the field empty"
  // for the Should-do (expected) list — mirrors safety `none_declared` (ADR-035).
  expected_none_declared: boolean;
  situational: SituationalItem[];
}

export interface ConditionRef {
  condition_id: number;
  subtype: string | null;
}

export interface SelectedCondition extends ConditionRef {
  name: string;
}

export interface EvalCasePayload {
  conditions: ConditionRef[];
  // No authored_by (ADR-030): identity comes from the authenticated session.
  query: string;
  what_this_evaluates: string;
  // "What are you asking?" Sent to the AI after the scenario.
  query_scope: string;
  earlier_note?: string;
  provenance_notes: string;
  // Case-level provenance tier (ADR-033). Null only for the edit path before
  // the author of a pre-v1.6 case has picked one; the server rejects a null
  // on submit.
  guideline_provenance: string | null;
  diagnoses: { primary: string; critical_differentials: string[]; other_considerations: string[] };
  investigations: TierGroup;
  treatments: TierGroup;
  complications: string[];
  monitoring: { required_elements: string[]; expected_elements: string[] };
  // Flat by design (ADR-028): a finding either warrants escalation or not.
  escalation: string[];
  // "Not needed for this patient". Exactly one of the two must hold.
  escalation_none_declared: boolean;
  // "Nothing to add" on the "When it depends" step (situational items).
  // Stored in the case JSON; no column.
  situational_none_declared: boolean;
  safety: { free_text: string[]; none_declared: boolean };
  reasoning_archetypes: string[];
  other_archetypes: string[];
  // Set so a successful submit retires the draft it came from.
  draft_id?: string | null;
  // The versions of that draft (create) and of the case (edit) this form was
  // built on. The server answers 409 with its own copy if it has moved on.
  draft_updated_at?: string | null;
  base_updated_at?: string | null;
}

// An unfinished case, owned server-side (ADR-034) so it follows the author
// between devices instead of living in one browser.
export interface CaseDraftDto {
  id: string;
  condition_ids: ConditionRef[];
  form_state: Record<string, unknown>;
  screen_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreatedCase {
  id: number;
  case_id: string;
  warnings: string[];
}

export type FeedbackFlow = "authoring" | "decomposition";

export interface FeedbackItem {
  id: number;
  user: string;
  user_email: string | null;
  flow: FeedbackFlow;
  context: string | null;
  note: string;
  created_at: string;
}
