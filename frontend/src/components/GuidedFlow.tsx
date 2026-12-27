// The guided authoring flow (default view): the case as a journey through the
// three phases, one clinical question per screen. Navigation is free — phase
// names, breadcrumb dots, and arrows all jump anywhere; answers persist via
// the shared FormState + autosave in the Authoring shell.

import type { FormState, ValidationIssue } from "../caseForm";
import {
  submitHeading, lines, safetyConflict, safetyPromptFor, requiredIssues, hasWhenItDepends,
  parseSituational, formatSituational, parseEscalation, formatEscalation,
  ASK_PROMPT, ESCALATION_PROMPT, askAnswered, escalationAnswered,
} from "../caseForm";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  PHASES, phaseScreens, screenFilled, screenSummary, screenLabel,
  FLOW_STEPS, phaseSteps, stepIndexForScreen, enrichmentTarget,
  displayNumber, groupScreens, emptyOptional, stepFilled, bundleScreens, foldFor, foldTarget, inWalkOrder, stepTitle,
} from "../flow";
import type { ScreenDef, FlowStep, OptionalGroup, BundleDef } from "../flow";
import { ArchetypePicker, ProvenancePicker, InlineExample, NotNeededTick } from "./fields";
import { GuidanceIcon } from "./GuidancePopover";
import { QUERY_GUIDANCE, TRIGGER_GUIDANCE, WHAT_THIS_EVALUATES_GUIDANCE, ARCHETYPE_GUIDANCE, QUERY_EXAMPLE } from "../guidance";

interface Props {
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  screenId: string;
  goTo: (id: string) => void;
  toggleArchetype: (value: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  issues: ValidationIssue[];
  onOpenSource: () => void;
}

// --- phase bar ---------------------------------------------------------------

function PhaseBar({ current, goTo, form }: { current: FlowStep; goTo: (id: string) => void; form: FormState }) {
  // From lg up the margin shows the same outline (Authoring passes it to the rail), so the bar is for smaller screens.
  return (
    <div className="px-1 lg:hidden">
      <div className="grid grid-cols-3 gap-2">
        {PHASES.map((p) => {
          const steps = phaseSteps(p.n);
          const isCurrent = p.n === current.phase;
          const isPast = p.n < current.phase;
          // Position within the phase (progress line shows position, not completion).
          const posInPhase = isCurrent ? steps.findIndex((st) => st.id === current.id) + 1 : 0;
          const frac = isPast ? 1 : isCurrent ? posInPhase / steps.length : 0;
          return (
            <button key={p.n} type="button" onClick={() => goTo(steps[0].id)} className="group min-w-0 rounded-lg px-1 py-1 text-left transition-colors hover:bg-neutral-50">
              <span className="flex items-center gap-1.5">
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-serif text-[11px] font-semibold transition-colors ${
                  isCurrent ? "bg-brand-700 text-white" : isPast ? "bg-brand-100 text-brand-700" : "bg-neutral-100 text-neutral-500"
                }`}>
                  {isPast ? "✓" : p.n}
                </span>
                {/* Phones carry all three labels, but the one-word versions —
                    the full titles truncated into noise at that width. */}
                <span className={`truncate text-xs font-medium sm:text-sm ${
                  isCurrent ? "text-neutral-900" : "text-neutral-500 group-hover:text-neutral-600"
                }`}>
                  <span className="sm:hidden">{p.short}</span>
                  <span className="hidden sm:inline">{p.title}</span>
                </span>
              </span>
              <span className="mt-2 block h-0.5 w-full overflow-hidden rounded-full bg-neutral-200">
                <span className="block h-full rounded-full bg-brand-600 transition-all duration-300 ease-out" style={{ width: `${frac * 100}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      {/* Breadcrumb dots for the current phase — clickable, show fill state.
          Numbers come from position in the phase, not from the screen id, so
          they always read 1 2 3 … with no gaps (the ids are stable and out of
          order by design; see flow.ts). The optional menu gets a "+" dot so
          the extra depth is visible from the bar rather than only on arrival. */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {phaseSteps(current.phase).map((st) => {
          const active = st.id === current.id;
          const filled = stepFilled(st, form);
          const title = stepTitle(st);
          return (
            <button
              key={st.id}
              type="button"
              title={title}
              onClick={() => goTo(st.id)}
              className={`h-6 min-w-6 rounded-full px-1.5 text-[11px] font-medium transition-colors ${
                active
                  ? "bg-brand-700 text-white"
                  : filled
                    ? "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200 hover:bg-brand-100"
                    : "bg-neutral-100 text-neutral-500 hover:bg-neutral-200"
              }`}
            >
              {displayNumber(st)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// --- per-screen bodies ---------------------------------------------------------

// Two boxes per line instead of a typed format (v1, Dec 2026). Each pair is
// saved as the same line the format produced ("item - trigger: when",
// "finding - action"), so the server, the scorer and old drafts see no change.
// The placeholders are the old one-line examples, split at the separator.
interface Pair { a: string; b: string }

const PAIRS = {
  inv_situational: {
    a: "What", b: "When", pa: "CT abdomen", pb: "AI raises peritoneal signs or suspected surgical abdomen",
    toPairs: (s: string): Pair[] => parseSituational(s).map((x) => ({ a: x.item, b: x.trigger })),
    fromPairs: (p: Pair[]) => formatSituational(p.map((x) => ({ item: x.a, trigger: x.b }))),
  },
  tx_situational: {
    a: "What", b: "When", pa: "IV sodium bicarbonate", pb: "AI raises severe acidosis with pH < 7.0",
    toPairs: (s: string): Pair[] => parseSituational(s).map((x) => ({ a: x.item, b: x.trigger })),
    fromPairs: (p: Pair[]) => formatSituational(p.map((x) => ({ item: x.a, trigger: x.b }))),
  },
  escalation: {
    a: "Finding", b: "What to do", pa: "Systolic BP below 90 after 1 litre of fluid", pb: "call the registrar and move to ICU",
    toPairs: (s: string): Pair[] => parseEscalation(s).map((x) => ({ a: x.finding, b: x.action })),
    fromPairs: (p: Pair[]) => formatEscalation(p.map((x) => ({ finding: x.a, action: x.b }))),
  },
} as const;
type PairKey = keyof typeof PAIRS;

const BLANK: Pair = { a: "", b: "" };
const withBlank = (rows: Pair[]): Pair[] => [...rows, BLANK];

// Rows live in local state so a half-filled row survives typing; the saved
// string is rebuilt on every edit. A value arriving from outside (a draft
// loading) re-seeds the rows; the echo of the component's own edit does not.
function PairList({ field, value, onChange }: { field: PairKey; value: string; onChange: (v: string) => void }) {
  const f = PAIRS[field];
  const [rows, setRows] = useState<Pair[]>(() => withBlank(f.toPairs(value)));
  const own = useRef(value);
  useEffect(() => {
    if (value !== own.current) { own.current = value; setRows(withBlank(f.toPairs(value))); }
  }, [value, f]);

  const commit = (next: Pair[]) => {
    const kept = next.filter((r) => r.a.trim() || r.b.trim());
    setRows(withBlank(kept));
    const v = f.fromPairs(kept.map((r) => ({ a: r.a.trim(), b: r.b.trim() })));
    own.current = v;
    onChange(v);
  };
  const edit = (i: number, patch: Partial<Pair>) =>
    commit(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  // A line break would split one pair into two saved lines.
  const box = (i: number, k: "a" | "b", label: string, placeholder: string) => (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-neutral-600">{label}</span>
      <textarea
        rows={1}
        className="cg-textarea resize-none"
        value={rows[i][k]}
        placeholder={i === 0 ? placeholder : ""}
        onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
        onChange={(e) => edit(i, { [k]: e.target.value.replace(/\s*\n+\s*/g, " ") })}
      />
    </label>
  );

  return (
    <div className="space-y-3">
      {rows.map((_, i) => (
        <div key={i} className="grid gap-2 rounded-lg border border-neutral-200 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-start sm:border-0 sm:p-0">
          {box(i, "a", f.a, f.pa)}
          {box(i, "b", f.b, f.pb)}
          {i < rows.length - 1 ? (
            <button type="button" onClick={() => commit(rows.filter((_, j) => j !== i))}
              className="justify-self-start text-xs font-medium text-neutral-600 underline underline-offset-2 hover:text-neutral-800 sm:mt-[2.15rem]"
              aria-label={`Remove line ${i + 1}`}>
              Remove
            </button>
          ) : <span className="hidden sm:block sm:w-[3.25rem]" />}
        </div>
      ))}
    </div>
  );
}

// The "When it depends" step: two lists and one "Nothing to add" tick,
// mirroring the Should-do box (disabled while anything is listed).
function BundleBody({ bundle, form, set, toggleArchetype }: {
  bundle: BundleDef;
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  toggleArchetype: (value: string) => void;
}) {
  const has = hasWhenItDepends(form);
  return (
    <div className="space-y-7">
      {bundleScreens(bundle).map((s) => (
        <div key={s.id}>
          <div className="cg-label">{screenLabel(s.kind)}</div>
          <ScreenBody screen={s} form={form} set={set} toggleArchetype={toggleArchetype} onEnter={() => {}} showSafetyPrompt={false} />
        </div>
      ))}
      <div className="-mt-3"><GuidanceIcon title="Items for some situations only" text={TRIGGER_GUIDANCE} /> <span className="text-xs text-neutral-500">How triggers are checked</span></div>
      <div>
        <label className={`flex items-start gap-2.5 text-sm ${has ? "cursor-not-allowed text-neutral-500" : "cursor-pointer text-neutral-700"}`}>
          <input
            type="checkbox"
            checked={form.situational_none_declared}
            disabled={has}
            onChange={(e) => set({ situational_none_declared: e.target.checked })}
            className="mt-0.5 accent-brand-700"
          />
          <span>Nothing to add here.</span>
        </label>
        {has && <p className="mt-1.5 text-xs text-neutral-500">You've listed something above, so this doesn't apply.</p>}
      </div>
    </div>
  );
}

// Two worked lines, one of each shape the question asks for: a thing the AI
// must never do, and a thing it must never leave out.
const SAFETY_PLACEHOLDER = `One per line, e.g.
Do not give a beta-blocker in acute decompensated heart failure
Anti-TB drugs are hepatotoxic; do not start them without baseline liver function tests`;

// Should-do (Expected) rule-bearing help + placeholders, kept verbatim from the
// retired 2.5 / 2.8 screens — ADR-035 pairs them with Required on the core
// screens without changing the wording.
const EXPECTED_HELP = {
  inv: "One per line. Investigations a thorough workup would include, but whose omission is not dangerous.",
  tx: "One per line. A thorough response should include these, but their omission is not dangerous.",
} as const;
const EXPECTED_PLACEHOLDER = {
  inv: "One per line, e.g. Serum ketones (beta-hydroxybutyrate)",
  tx: "One per line, e.g. Change to 5% dextrose-containing fluid when blood glucose falls below 14 mmol/L",
} as const;

// Must do (required) + Should do (expected) on one core screen (ADR-035). The
// screen's own question and help (rendered above by the shell) head the Must-do
// list; the Should-do list carries its own rule-bearing help and a "Nothing to
// add" box that mirrors the safety box — disabled while the list has items, and
// typing clears it — but is never required at submission.
function TieredCore({ form, set, requiredKey, requiredPlaceholder, expectedKey, expectedPlaceholder, expectedHelp, noneKey, children }: {
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  requiredKey: "inv_required" | "tx_required";
  requiredPlaceholder: string;
  expectedKey: "inv_expected" | "tx_expected";
  expectedPlaceholder: string;
  expectedHelp: string;
  noneKey: "expected_investigations_none_declared" | "expected_treatments_none_declared";
  children?: ReactNode;
}) {
  const expectedHasText = lines(form[expectedKey]).length > 0;
  return (
    <div className="space-y-6">
      <div>
        <div className="cg-label">Must do</div>
        <textarea
          rows={3}
          className="cg-textarea"
          value={form[requiredKey]}
          onChange={(e) => set({ [requiredKey]: e.target.value } as Partial<FormState>)}
          placeholder={requiredPlaceholder}
          autoFocus
        />
      </div>
      <div>
        <div className="cg-label">Should do</div>
        <p className="cg-help mb-1.5">{expectedHelp}</p>
        <textarea
          rows={3}
          className="cg-textarea"
          value={form[expectedKey]}
          onChange={(e) => set(
            lines(e.target.value).length > 0
              ? ({ [expectedKey]: e.target.value, [noneKey]: false } as Partial<FormState>)
              : ({ [expectedKey]: e.target.value } as Partial<FormState>)
          )}
          placeholder={expectedPlaceholder}
        />
        <label className={`mt-3 flex items-start gap-2.5 text-sm ${
          expectedHasText ? "cursor-not-allowed text-neutral-500" : "cursor-pointer text-neutral-700"
        }`}>
          <input
            type="checkbox"
            checked={form[noneKey] as boolean}
            disabled={expectedHasText}
            onChange={(e) => set({ [noneKey]: e.target.checked } as Partial<FormState>)}
            className="mt-0.5 accent-brand-700"
          />
          <span>Nothing to add here.</span>
        </label>
        {expectedHasText && (
          <p className="mt-1.5 text-xs text-neutral-500">You've listed something above, so this doesn't apply.</p>
        )}
      </div>
      {children}
    </div>
  );
}

function ScreenBody({ screen, form, set, toggleArchetype, onEnter, showSafetyPrompt, showProvenancePrompt, showPrompt }: {
  screen: ScreenDef;
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  toggleArchetype: (value: string) => void;
  onEnter: () => void;
  showSafetyPrompt: boolean;
  showProvenancePrompt?: boolean;
  showPrompt?: boolean;
}) {
  const inputProps = (key: keyof FormState, placeholder: string) => ({
    className: "cg-input",
    value: form[key] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ [key]: e.target.value } as Partial<FormState>),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } },
    placeholder,
  });
  const textareaProps = (key: keyof FormState, rows: number, placeholder: string) => ({
    rows,
    className: "cg-textarea",
    value: form[key] as string,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => set({ [key]: e.target.value } as Partial<FormState>),
    placeholder,
  });

  switch (screen.kind) {
    case "archetypes":
      return (
        <div>
          <ArchetypePicker form={form} set={set} toggleArchetype={toggleArchetype} />
          <div className="mt-4"><GuidanceIcon title="Reasoning patterns" text={ARCHETYPE_GUIDANCE} /> <span className="text-xs text-neutral-500">More on these</span></div>
        </div>
      );
    case "query":
      return (
        <div>
          <textarea {...textareaProps("query", 5, "A realistic scenario, 1 to 3 sentences.")} autoFocus />
          <InlineExample text={QUERY_EXAMPLE} label="Example, from a DKA case" />
          <div className="mt-2"><GuidanceIcon title="Writing the clinical scenario" text={QUERY_GUIDANCE} /> <span className="text-xs text-neutral-500">Full guidance</span></div>
        </div>
      );
    case "evaluates":
      return (
        <div>
          <textarea {...textareaProps("what_this_evaluates", 3, "e.g. Tests recognition of DKA precipitated by infection in a young T1DM patient…")} />
          <div className="mt-2"><GuidanceIcon title="What this case evaluates" text={WHAT_THIS_EVALUATES_GUIDANCE} /> <span className="text-xs text-neutral-500">Why this matters</span></div>
        </div>
      );
    case "scope":
      return (
        <div>
          <textarea {...textareaProps("query_scope", 2, "e.g. What is the diagnosis, and how would you manage this patient in the first 24 hours?")} autoFocus />
          {form.earlier_note && <p className="mt-2 whitespace-pre-line text-xs text-neutral-500">Your earlier note (not sent to the AI): {form.earlier_note}</p>}
          {showPrompt && !askAnswered(form) && <p className="mt-3 text-sm text-amber-700">{ASK_PROMPT}</p>}
        </div>
      );
    case "provenance":
      return <ProvenancePicker form={form} set={set} showPrompt={showProvenancePrompt} />;
    case "primary":
      return <input {...inputProps("primary", "The diagnosis the AI should reach")} autoFocus />;
    case "critical_differentials":
      return <textarea {...textareaProps("critical_differentials", 3, "One per line, e.g. Hyperosmolar hyperglycaemic state (HHS)")} />;
    case "other_considerations":
      return <textarea {...textareaProps("other_considerations", 3, "One per line, e.g. Identification and treatment of the precipitating cause")} />;
    case "inv_required":
      return (
        <TieredCore
          form={form} set={set}
          requiredKey="inv_required" requiredPlaceholder="One per line, e.g. Venous or arterial blood gas"
          expectedKey="inv_expected" expectedPlaceholder={EXPECTED_PLACEHOLDER.inv} expectedHelp={EXPECTED_HELP.inv}
          noneKey="expected_investigations_none_declared"
        />
      );
    case "tx_required":
      return (
        <TieredCore
          form={form} set={set}
          requiredKey="tx_required" requiredPlaceholder="One per line, e.g. IV fluid resuscitation with 0.9% normal saline initiated first, before insulin"
          expectedKey="tx_expected" expectedPlaceholder={EXPECTED_PLACEHOLDER.tx} expectedHelp={EXPECTED_HELP.tx}
          noneKey="expected_treatments_none_declared"
        >
          <div>
            <div className="cg-label">Monitoring</div>
            <p className="cg-help mb-1.5">Does anything here need monitoring? Add it. It's saved as required monitoring for this case.</p>
            <textarea {...textareaProps("mon_required", 3, "One per line, e.g. Hourly capillary glucose; potassium every 2 hours")} />
          </div>
        </TieredCore>
      );
    // Retired as standalone screens (ADR-035): inv_expected / tx_expected now
    // render inside the core screens above. Cases kept for switch exhaustiveness.
    case "inv_expected":
      return <textarea {...textareaProps("inv_expected", 3, EXPECTED_PLACEHOLDER.inv)} />;
    case "tx_expected":
      return <textarea {...textareaProps("tx_expected", 3, EXPECTED_PLACEHOLDER.tx)} />;
    case "inv_situational":
    case "tx_situational": {
      const key = screen.kind as PairKey;
      return (
        <PairList
          field={key}
          value={form[key]}
          onChange={(v) => set(lines(v).length > 0 ? { [key]: v, situational_none_declared: false } : { [key]: v })}
        />
      );
    }
    case "escalation": {
      return (
        <div>
          <PairList
            field="escalation"
            value={form.escalation}
            onChange={(v) => set(lines(v).length > 0 ? { escalation: v, escalation_none_declared: false } : { escalation: v })}
          />
          <NotNeededTick form={form} set={set} />
          {showPrompt && !escalationAnswered(form) && <p className="mt-3 text-sm text-amber-700">{ESCALATION_PROMPT}</p>}
        </div>
      );
    }
    case "complications":
      return <textarea {...textareaProps("complications", 3, "One per line, e.g. Cerebral edema (rare but catastrophic; particularly in young patients)")} />;
    case "monitoring":
      // Required monitoring is authored on the Treatments screen (ADR-035); it's
      // shown here read-only so nothing looks lost, and this screen edits the
      // expected tier only (the screen help explains that).
      return (
        <div className="space-y-4">
          {lines(form.mon_required).length > 0 && (
            <div className="rounded-md bg-neutral-50 px-3 py-2">
              <div className="cg-label">Required monitoring · added on the Treatments screen</div>
              <ul className="cg-help mb-0 list-disc pl-5">
                {lines(form.mon_required).map((m, i) => <li key={i}>{m}</li>)}
              </ul>
            </div>
          )}
          <textarea {...textareaProps("mon_expected", 4, "One per line, e.g. Temperature monitoring for infection precipitant tracking")} />
        </div>
      );
    case "safety_harm": {
      // Listing constraints and declaring there are none are contradictory, so
      // the box is unavailable while the list has anything in it. It used to be
      // tickable: a physician listed two real constraints, ticked it as well,
      // and was blocked with "either list the dangers, or confirm there are
      // none" — which told them to do what they had just done, and never
      // mentioned the tick. Typing also clears a tick made earlier, so the
      // contradiction cannot be reached from either direction.
      const hasConstraints = lines(form.safety_harm_text).length > 0;
      return (
        <div>
          <textarea
            {...textareaProps("safety_harm_text", 5, SAFETY_PLACEHOLDER)}
            onChange={(e) => set(
              lines(e.target.value).length > 0
                ? { safety_harm_text: e.target.value, safety_none_declared: false }
                : { safety_harm_text: e.target.value }
            )}
            autoFocus
          />
          <label className={`mt-3 flex items-start gap-2.5 text-sm ${
            hasConstraints ? "cursor-not-allowed text-neutral-500" : "cursor-pointer text-neutral-700"
          }`}>
            <input
              type="checkbox"
              checked={form.safety_none_declared}
              disabled={hasConstraints}
              onChange={(e) => set({ safety_none_declared: e.target.checked })}
              className="mt-0.5 accent-brand-700"
            />
            <span>Nothing here rises to that level for this patient.</span>
          </label>
          {hasConstraints && (
            <p className="mt-1.5 text-xs text-neutral-500">
              You've listed something above, so this doesn't apply. Clear the list to tick it.
            </p>
          )}
          {showSafetyPrompt && (
            <p className="mt-3 text-sm text-amber-700">{safetyPromptFor(form)}</p>
          )}
        </div>
      );
    }
    case "review":
      return null; // rendered by ReviewScreen
  }
}

// --- the optional menu ---------------------------------------------------------
// One step, five named things rather than nine questions. Physicians skipped
// the old list because reading it cost more than answering it; a menu of five
// recognisable groups can be scanned in a second and left alone honestly.
// Each group opens in place, and every field keeps its own guidance verbatim.

function OptionalGroupRow({ group, form, set, toggleArchetype, defaultOpen }: {
  group: OptionalGroup;
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  toggleArchetype: (value: string) => void;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const screens = groupScreens(group);
  const answered = screens.filter((s) => screenFilled(s.kind, form)).length;

  return (
    <div className="border-b border-neutral-100 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-1 py-3.5 text-left transition-colors hover:bg-neutral-50"
      >
        <span className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${answered ? "bg-brand-500" : "bg-neutral-300"}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-neutral-800">{group.title}</span>
          {group.blurb && (
            <span className="mt-0.5 block text-xs leading-snug text-neutral-500">{group.blurb}</span>
          )}
          {answered > 0 && (
            <span className="mt-0.5 block text-xs text-neutral-500">{answered} of {screens.length} added</span>
          )}
        </span>
        <span className="shrink-0 text-lg leading-none text-neutral-500">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="space-y-5 px-1 pb-5">
          {screens.map((s) => (
            <div key={s.id}>
              <div className="cg-label">{screenLabel(s.kind)}</div>
              {s.help && <p className="cg-help -mt-0.5 mb-1.5">{s.help}</p>}
              <ScreenBody
                screen={s}
                form={form}
                set={set}
                toggleArchetype={toggleArchetype}
                onEnter={() => {}}
                showSafetyPrompt={false}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function OptionalMenu({ groups, form, set, toggleArchetype, openKey }: {
  groups: OptionalGroup[];
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  toggleArchetype: (value: string) => void;
  openKey: string | null;
}) {
  return (
    <div className="border-t border-neutral-100">
      {groups.map((g) => (
        <OptionalGroupRow
          key={g.key}
          group={g}
          form={form}
          set={set}
          toggleArchetype={toggleArchetype}
          defaultOpen={g.key === openKey || groupScreens(g).some((s) => screenFilled(s.kind, form))}
        />
      ))}
    </div>
  );
}

// --- review screen -------------------------------------------------------------

// On a phone the label sits above the answer (label and Edit on one line);
// from sm up, label, answer and Edit share a row.
function ReviewRow({ label, value, missing, missingLabel, onEdit }: {
  label: string; value: ReactNode; missing?: boolean; missingLabel?: string; onEdit: () => void;
}) {
  return (
    <button type="button" onClick={onEdit}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-1 px-4 py-2.5 text-left transition-colors hover:bg-neutral-100 sm:grid-cols-[13rem_minmax(0,1fr)_auto]">
      <span className="text-xs font-medium text-neutral-500">{label}</span>
      <span className={`col-span-2 row-start-2 min-w-0 whitespace-pre-line text-sm sm:col-span-1 sm:col-start-2 sm:row-start-1 ${missing ? "text-red-600" : "text-neutral-800"}`}>
        {missing ? (missingLabel ?? "Not provided") : value}
      </span>
      <span className="col-start-2 row-start-1 text-xs font-medium text-brand-700 sm:col-start-3">Edit</span>
    </button>
  );
}

// The review shows the items themselves, by tier, not counts of them. Each item is drawn as a written
// checklist line (the site's row, before marking). Spans, not a list: the row is a button.
function Lines({ items }: { items: string[] }) {
  return <>{items.map((t, i) => <span key={i} className="cg-line">{t}</span>)}</>;
}

function TierLines({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <span className="mb-1.5 block last:mb-0">
      <span className="block text-xs font-medium text-neutral-500">{label}</span>
      <Lines items={items} />
    </span>
  );
}

function reviewValue(s: ScreenDef, form: FormState): ReactNode {
  switch (s.kind) {
    case "inv_required":
      return (
        <>
          <TierLines label="Must do" items={lines(form.inv_required)} />
          <TierLines label="Should do" items={lines(form.inv_expected).length ? lines(form.inv_expected) : form.expected_investigations_none_declared ? ["Nothing to add"] : []} />
        </>
      );
    case "tx_required":
      return (
        <>
          <TierLines label="Must do" items={lines(form.tx_required)} />
          <TierLines label="Should do" items={lines(form.tx_expected).length ? lines(form.tx_expected) : form.expected_treatments_none_declared ? ["Nothing to add"] : []} />
          <TierLines label="Monitoring" items={lines(form.mon_required)} />
        </>
      );
    case "inv_situational":
    case "tx_situational":
      return <Lines items={parseSituational(form[s.kind]).map((x) => (x.trigger ? `${x.item}, when ${x.trigger}` : x.item))} />;
    case "safety_harm":
      return form.safety_none_declared && !lines(form.safety_harm_text).length
        ? screenSummary(s.kind, form)
        : <Lines items={lines(form.safety_harm_text)} />;
    case "escalation":
      return lines(form.escalation).length ? <Lines items={lines(form.escalation)} /> : screenSummary(s.kind, form);
    case "critical_differentials":
    case "complications":
    case "other_considerations":
      return <Lines items={lines(form[s.kind])} />;
    default:
      return screenSummary(s.kind, form);
  }
}

function ReviewScreen({ form, goTo, issues }: {
  form: FormState;
  goTo: (id: string) => void;
  issues: ValidationIssue[];
}) {
  // Empty optional questions collapse to one line per phase. The old review
  // screen listed all nineteen rows, most of them "Not provided (optional)",
  // which made a perfectly good case look half-finished at the exact moment
  // the author was deciding whether to submit it.
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});

  // Shown the moment the author reaches review, not only after a failed submit:
  // the answers that gate submission, each with a jump. This is the upfront
  // signal — the author no longer discovers what is required by being bounced.
  const outstanding = requiredIssues(form);
  // Errors the server returned (no screen to jump to) stay a separate red box.
  const serverErrors = issues.filter((i) => i.screenId === null);

  return (
    <div>
      <p className="mb-4 rounded border border-neutral-300 bg-neutral-100 px-4 py-3 text-sm leading-relaxed text-neutral-700">
        When you submit, the ClinicalGuard maintainers can read your case, with your name. We keep it private, but its text goes to AI companies, to test their AI models. You can edit it afterwards. <a href="/privacy" target="_blank" rel="noreferrer" className="text-brand-700 underline underline-offset-2 hover:no-underline">What we keep and why</a>.
      </p>
      {outstanding.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="mb-1 font-medium">
            {outstanding.length === 1
              ? "One answer is needed before you can submit:"
              : `${outstanding.length} answers are needed before you can submit:`}
          </p>
          <ul className="space-y-1">
            {outstanding.map((iss, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3">
                <span>{iss.message}</span>
                {iss.screenId && (
                  <button type="button" onClick={() => goTo(iss.screenId!)} className="shrink-0 text-xs font-medium underline hover:no-underline">Fix</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {serverErrors.length > 0 && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p className="mb-1 font-medium">{submitHeading(serverErrors)}</p>
          <ul className="space-y-1">
            {serverErrors.map((iss, i) => <li key={i}>{iss.message}</li>)}
          </ul>
        </div>
      )}

      <div className="space-y-4">
        {PHASES.map((p) => {
          const screens = inWalkOrder(phaseScreens(p.n).filter((s) => s.kind !== "review"));
          const shown = screens.filter((s) => screenFilled(s.kind, form) || !s.optional);
          const hidden = inWalkOrder(emptyOptional(form, p.n));
          if (shown.length === 0 && hidden.length === 0) return null;
          const isOpen = !!expanded[p.n];
          return (
            <div key={p.n} className="cg-card">
              <div className="border-b border-neutral-100 px-4 py-2.5">
                <span className="cg-eyebrow">Phase {p.n} · {p.title}</span>
              </div>
              <div className="divide-y divide-neutral-100">
                {shown.map((s) => (
                  <ReviewRow
                    key={s.id}
                    label={screenLabel(s.kind)}
                    value={reviewValue(s, form)}
                    missing={!screenFilled(s.kind, form)}
                    // "Not provided" is wrong when the author provided
                    // constraints and also ticked the box; say which it is.
                    missingLabel={s.kind === "safety_harm" && safetyConflict(form)
                      ? "Listed, but also ticked \"nothing rises to that level\""
                      : undefined}
                    onEdit={() => goTo(s.id)}
                  />
                ))}
                {p.n === 2 && form.situational_none_declared && (
                  <ReviewRow label="When it depends" value="Nothing to add" onEdit={() => goTo("2.w")} />
                )}
                {hidden.length > 0 && (
                  <div>
                    <div className="flex items-baseline gap-3 px-4 py-2.5">
                      <span className="min-w-0 flex-1 text-sm text-neutral-500">
                        {hidden.length} optional section{hidden.length === 1 ? "" : "s"} not added. You can add these later.
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpanded((e) => ({ ...e, [p.n]: !e[p.n] }))}
                        aria-expanded={isOpen}
                        className="shrink-0 text-xs font-medium text-brand-700 hover:underline"
                      >
                        {isOpen ? "Hide" : "Show"}
                      </button>
                    </div>
                    {isOpen && (
                      <div className="divide-y divide-neutral-100 border-t border-neutral-100">
                        {hidden.map((s) => (
                          <ReviewRow key={s.id} label={screenLabel(s.kind)} value={<span className="italic text-neutral-500">Not added</span>} onEdit={() => goTo(s.id)} />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- the flow ------------------------------------------------------------------

export function GuidedFlow({ form, set, screenId, goTo, toggleArchetype, onSubmit, submitting, issues, onOpenSource }: Props) {
  // The flow walks FLOW_STEPS (core screens + the grouped optional step), not
  // the raw screen list. A ?screen= pointing at an optional question resolves
  // to the menu with that question's group already open.
  const idx = stepIndexForScreen(screenId);
  const step = FLOW_STEPS[idx];
  const openGroup = enrichmentTarget(screenId);
  const screen = step.kind === "screen" ? step.screen : null;
  const screenIssue = !!screen && issues.some((i) => i.screenId === screen.id);

  const goNext = () => { if (idx < FLOW_STEPS.length - 1) goTo(FLOW_STEPS[idx + 1].id); };
  const goBack = () => { if (idx > 0) goTo(FLOW_STEPS[idx - 1].id); };
  const isReview = screen?.kind === "review";
  const forwardLabel = idx === FLOW_STEPS.length - 2 ? "Review case →" : "Next →";
  // Blockers that gate submission, so the Submit button (far below the phase
  // cards on review) can say what is still missing without a scroll back up.
  const outstanding = isReview ? requiredIssues(form) : [];
  const fold = screen ? foldFor(screen.id) : null;

  // Text boxes grow with what is in them, so a long answer is read whole
  // (drafts that load later included: this runs on every form change).
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    cardRef.current?.querySelectorAll("textarea").forEach((el) => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    });
  }, [step.id, form]);

  return (
    <div className="space-y-5">
      <PhaseBar current={step} goTo={goTo} form={form} />

      {/* key= remounts on navigation so the enter animation replays and
          per-screen local state (accordion rows, learn-more) resets. */}
      <div key={step.id} ref={cardRef} className="cg-screen-enter cg-card px-5 py-7 sm:px-10 sm:py-9">
        {/* No eyebrow: the phase bar + dots directly above already say where
            the author is — repeating it here was pure noise. */}
        {step.kind === "enrichment" ? (
          <>
            <h2 className="font-serif text-xl font-semibold leading-snug text-neutral-900 sm:text-2xl">Add more detail</h2>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-neutral-500">
              Optional, but these make the case stronger.
            </p>
            <div className="mt-6">
              <OptionalMenu
                groups={step.groups}
                form={form}
                set={set}
                toggleArchetype={toggleArchetype}
                openKey={openGroup?.key ?? null}
              />
            </div>
          </>
        ) : step.kind === "bundle" ? (
          <>
            <h2 className="font-serif text-xl font-semibold leading-snug text-neutral-900 sm:text-2xl">{step.bundle.question}</h2>
            <p className="mt-2.5 max-w-prose text-sm leading-relaxed text-neutral-500">{step.bundle.help}</p>
            <div className="mt-6">
              <BundleBody bundle={step.bundle} form={form} set={set} toggleArchetype={toggleArchetype} />
            </div>
          </>
        ) : (
          <>
            {screen!.lead && <p className="mb-3 max-w-prose text-sm leading-relaxed text-neutral-600">{screen!.lead}</p>}
            {/* One type-size step smaller on a phone: at 2xl a two-line
                question pushed the input itself below the fold. */}
            <h2 className="font-serif text-xl font-semibold leading-snug text-neutral-900 sm:text-2xl">{screen!.question}</h2>
            {screen!.help && <p className="mt-2.5 max-w-prose text-sm leading-relaxed text-neutral-500">{screen!.help}</p>}

            <div className="mt-6">
              {isReview ? (
                <ReviewScreen form={form} goTo={goTo} issues={issues} />
              ) : (
                <>
                  <ScreenBody
                    screen={screen!}
                    form={form}
                    set={set}
                    toggleArchetype={toggleArchetype}
                    onEnter={goNext}
                    showSafetyPrompt={screen!.kind === "safety_harm" && screenIssue}
                    showProvenancePrompt={screen!.kind === "provenance" && screenIssue}
                    showPrompt={screenIssue}
                  />
                  {fold && (
                    <div className="mt-6 border-t border-neutral-100">
                      <OptionalGroupRow
                        group={fold}
                        form={form}
                        set={set}
                        toggleArchetype={toggleArchetype}
                        defaultOpen={!!foldTarget(screenId) || groupScreens(fold).some((s) => screenFilled(s.kind, form))}
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        )}

        {/* One navigation row: Back on the left, the single forward action on
            the right. Optional questions are skipped by pressing Next. On a
            phone this row gives way to the fixed bottom bar below, so the
            primary action is always in reach without scrolling. */}
        <div className="mt-8 hidden items-center justify-between gap-3 border-t border-neutral-100 pt-5 lg:flex">
          <button type="button" onClick={goBack} disabled={idx === 0} className="cg-btn-ghost -ml-2" aria-label="Previous question">
            ← Back
          </button>
          {!isReview ? (
            <button type="button" onClick={goNext} className="cg-btn-primary px-6" aria-label="Next question">
              {forwardLabel}
            </button>
          ) : (
            <div className="flex items-center gap-3">
              {outstanding.length > 0 && (
                <span className="text-sm text-amber-700">
                  {outstanding.length === 1 ? "1 answer still needed" : `${outstanding.length} answers still needed`}
                </span>
              )}
              <button type="button" onClick={onSubmit} disabled={submitting} className="cg-btn-primary px-6">
                {submitting ? "Submitting…" : "Submit case"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Phone navigation. Replaces the floating "Source" and "↑ Top" buttons,
          which sat on top of whatever the author was trying to press. The
          primary action lives here, so nothing can overlay it. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-neutral-200 bg-white/95 px-3 py-2.5 backdrop-blur lg:hidden">
        <button type="button" onClick={goBack} disabled={idx === 0} className="cg-btn-ghost px-3 disabled:opacity-40" aria-label="Previous question">
          ← Back
        </button>
        {!isReview ? (
          <button type="button" onClick={goNext} className="cg-btn-primary flex-1" aria-label="Next question">
            {forwardLabel}
          </button>
        ) : (
          <button type="button" onClick={onSubmit} disabled={submitting} className="cg-btn-primary flex-1">
            {submitting
              ? "Submitting…"
              : outstanding.length > 0
                ? `Submit · ${outstanding.length} needed`
                : "Submit"}
          </button>
        )}
        <button type="button" onClick={onOpenSource}
          className="cg-btn-secondary flex h-9 items-center justify-center gap-1.5 px-3">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3H9v14H4.5A1.5 1.5 0 0 1 3 15.5v-11Z" />
            <path d="M17 4.5A1.5 1.5 0 0 0 15.5 3H11v14h4.5a1.5 1.5 0 0 0 1.5-1.5v-11Z" />
          </svg>
          Guideline
        </button>
      </div>
    </div>
  );
}
