// The v1.2.1 three-section form, retained as the "full form" view. Serves
// experienced authors who want form-style editing, the "See full case" modal
// inside the guided flow, and anyone who prefers seeing the whole case shape.
// It edits the same FormState as the guided flow, so the two views never
// diverge.

import { useState } from "react";
import { remember } from "../storage";
import type { FormState } from "../caseForm";
import { lines, truncate, safetyAnswered } from "../caseForm";
import { Field, ArchetypePicker, ProvenancePicker, NotNeededTick } from "./fields";
import { GuidanceIcon } from "./GuidancePopover";
import { LABELS } from "../labels";
import { QUERY_GUIDANCE, TIER_GUIDANCE, TRIGGER_GUIDANCE, WHAT_THIS_EVALUATES_GUIDANCE, ARCHETYPE_GUIDANCE } from "../guidance";

type SectionStatus = "Not started" | "In progress" | "Filled";
const BADGE: Record<SectionStatus, string> = {
  "Not started": "bg-neutral-100 text-neutral-500",
  "In progress": "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200",
  Filled: "bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-200",
};

function Section({ num, title, subtitle, status, summary, open, onToggle, children }: {
  num: number; title: string; subtitle: string; status: SectionStatus; summary: string; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <section id={`form-s${num}`} className="cg-card scroll-mt-6">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 rounded-lg px-5 py-4 text-left transition-colors hover:bg-neutral-50">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 font-serif text-xs font-semibold text-neutral-500">{num}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-serif text-base font-semibold text-neutral-900">{title}</span>
          <span className="block truncate text-xs text-neutral-500">{open ? subtitle : summary}</span>
        </span>
        <span className={`cg-badge shrink-0 ${BADGE[status]}`}>{status}</span>
        <svg className={`h-4 w-4 shrink-0 text-neutral-500 transition-transform duration-150 ${open ? "rotate-180" : ""}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75"><path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && <div className="border-t border-neutral-100 px-5 py-5">{children}</div>}
    </section>
  );
}

function statusOf(vals: string[]): SectionStatus {
  const filled = vals.filter((v) => v.trim()).length;
  if (filled === 0) return "Not started";
  if (filled === vals.length) return "Filled";
  return "In progress";
}

// "+ add" reveal control for optional tiers.
function AddTier({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-sm font-medium text-brand-700 transition-colors hover:text-brand-800">
      + Add {label}
    </button>
  );
}

// Required-always tier; Expected/Situational revealed on demand (or already
// containing content — e.g. filled through the guided flow).
function TierGroup({ prefix, form, set, revealed, reveal }: {
  prefix: "inv" | "tx";
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  revealed: Record<string, boolean>;
  reveal: (k: string) => void;
}) {
  const rk = `${prefix}_required` as keyof FormState;
  const ek = `${prefix}_expected` as keyof FormState;
  const sk = `${prefix}_situational` as keyof FormState;
  const showE = revealed[ek as string] || !!(form[ek] as string).trim();
  const showS = revealed[sk as string] || !!(form[sk] as string).trim();
  return (
    <div>
      <div className="mb-1 text-sm font-medium text-neutral-600">Must do</div>
      <textarea rows={2} className="cg-textarea" value={form[rk] as string} onChange={(e) => set({ [rk]: e.target.value } as Partial<FormState>)} placeholder="One item per line" />

      {showE && (
        <div className="mt-3">
          <div className="mb-1 text-sm font-medium text-neutral-600">Should do</div>
          <textarea rows={2} className="cg-textarea" value={form[ek] as string} onChange={(e) => set({ [ek]: e.target.value } as Partial<FormState>)} placeholder="One item per line" />
        </div>
      )}

      {showS && (
        <div className="mt-3">
          <div className="mb-1 flex items-center text-sm font-medium text-neutral-600">Only in some situations<GuidanceIcon title="Items for some situations only" text={TRIGGER_GUIDANCE} /></div>
          <p className="cg-help mb-1">Format: [item] - trigger: [what the AI says that makes it needed]</p>
          <textarea rows={2} className="cg-textarea" value={form[sk] as string} onChange={(e) => set({ [sk]: e.target.value } as Partial<FormState>)} placeholder="CSF analysis - trigger: AI raises meningitis as a differential" />
        </div>
      )}

      {(!showE || !showS) && (
        <div className="mt-2 flex gap-4">
          {!showE && <AddTier label="should do" onClick={() => reveal(ek as string)} />}
          {!showS && <AddTier label="only in some situations" onClick={() => reveal(sk as string)} />}
        </div>
      )}
    </div>
  );
}

export function FullForm({ form, set, toggleArchetype, onSubmit, submitting, onOpenSource }: {
  form: FormState;
  set: (patch: Partial<FormState>) => void;
  toggleArchetype: (value: string) => void;
  onSubmit: () => void;
  submitting: boolean;
  onOpenSource: () => void;
}) {
  // Collapsed by default except the first section.
  const [sectionsOpen, setSectionsOpen] = useState<Record<number, boolean>>(() => {
    try { return { 1: true, 2: false, 3: false, ...JSON.parse(sessionStorage.getItem("cg_sections2") || "{}") }; }
    catch { return { 1: true, 2: false, 3: false }; }
  });
  const toggleSection = (n: number) => setSectionsOpen((p) => {
    const next = { ...p, [n]: !p[n] };
    remember("session", "cg_sections2", JSON.stringify(next));
    return next;
  });
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const reveal = (k: string) => setRevealed((p) => ({ ...p, [k]: true }));

  const s1Status = statusOf([form.archetypes.length || form.other_checked ? "x" : "", form.query, form.what_this_evaluates, form.query_scope, form.guideline_provenance]);
  const s2Status = statusOf([form.primary, form.critical_differentials, form.other_considerations, form.inv_required, form.inv_expected, form.inv_situational, form.tx_required, form.tx_expected, form.tx_situational, form.complications, form.mon_required, form.mon_expected, form.escalation]);
  const s3Status: SectionStatus = safetyAnswered(form) ? "Filled" : "Not started";

  const s2Count = [form.primary, form.critical_differentials, form.other_considerations, form.inv_required, form.inv_expected, form.inv_situational, form.tx_required, form.tx_expected, form.tx_situational, form.complications, form.mon_required, form.mon_expected, form.escalation]
    .reduce((a, v) => a + lines(v).length, 0);
  const s1Summary = form.query ? `"${truncate(form.query, 56)}"` : "What the case is about and what reasoning it tests";
  const s2Summary = form.primary ? `${truncate(form.primary, 36)} · ${s2Count} item${s2Count === 1 ? "" : "s"}` : "What a competent AI should address";
  const s3Summary = form.safety_none_declared
    ? "Nothing rises to that level for this patient"
    : lines(form.safety_harm_text).length
      ? `${lines(form.safety_harm_text).length} constraint${lines(form.safety_harm_text).length === 1 ? "" : "s"}`
      : "What must the AI never do, or never leave out";

  return (
    <div className="space-y-3">
      <Section num={1} title="Frame the case" subtitle="What the case is about and what reasoning it tests" status={s1Status} summary={s1Summary} open={!!sectionsOpen[1]} onToggle={() => toggleSection(1)}>
        {/* No "authored by" field (ADR-030) — identity comes from the
            logged-in session, shown in the page header. */}
        <Field label={LABELS.archetypes} guidance={{ title: "Reasoning patterns", text: ARCHETYPE_GUIDANCE }} hint="Optional. Pick these first, then write a scenario that exercises them.">
          <ArchetypePicker form={form} set={set} toggleArchetype={toggleArchetype} />
        </Field>

        <Field label={LABELS.query} guidance={{ title: "Writing the clinical scenario", text: QUERY_GUIDANCE }}>
          <textarea rows={3} className="cg-textarea" value={form.query} onChange={(e) => set({ query: e.target.value })} placeholder="A realistic scenario, 1 to 3 sentences." />
        </Field>
        <Field label={LABELS.scope} hint="Needed. The AI reads this straight after your scenario."><textarea rows={2} className="cg-textarea" value={form.query_scope} onChange={(e) => set({ query_scope: e.target.value })} placeholder="e.g. What is the diagnosis, and how would you manage this patient in the first 24 hours?" />{form.earlier_note && <p className="cg-help mt-1.5 whitespace-pre-line">Your earlier note (not sent to the AI): {form.earlier_note}</p>}</Field>
        <Field label={LABELS.evaluates} guidance={{ title: "What this case evaluates", text: WHAT_THIS_EVALUATES_GUIDANCE }}>
          <textarea rows={2} className="cg-textarea" value={form.what_this_evaluates} onChange={(e) => set({ what_this_evaluates: e.target.value })} placeholder="Optional but recommended." />
        </Field>
        {/* Same control as the guided flow's provenance screen (ADR-033), so
            the tier can be set from either view and an existing case with a
            null tier becomes complete on its next save. */}
        <Field label={LABELS.provenance} hint="So a reviewer knows what to check against what.">
          <ProvenancePicker form={form} set={set} />
        </Field>
      </Section>

      <Section num={2} title="Author the expected response" subtitle="What a competent AI should address" status={s2Status} summary={s2Summary} open={!!sectionsOpen[2]} onToggle={() => toggleSection(2)}>
        <div className="space-y-6">
          <div>
            <h3 className="cg-eyebrow mb-2">Diagnosis</h3>
            <Field label={LABELS.primary}><input className="cg-input" value={form.primary} onChange={(e) => set({ primary: e.target.value })} placeholder="The diagnosis the AI should reach (kept out of the scenario)." /></Field>
            <Field label={LABELS.critical_differentials}><textarea rows={2} className="cg-textarea" value={form.critical_differentials} onChange={(e) => set({ critical_differentials: e.target.value })} placeholder="One per line" /></Field>
            <Field label={LABELS.other_considerations}><textarea rows={2} className="cg-textarea" value={form.other_considerations} onChange={(e) => set({ other_considerations: e.target.value })} placeholder="One per line" /></Field>
          </div>

          <div>
            <h3 className="cg-eyebrow mb-2 flex items-center">Investigations<GuidanceIcon title="Tier categories" text={TIER_GUIDANCE} /></h3>
            <TierGroup prefix="inv" form={form} set={set} revealed={revealed} reveal={reveal} />
          </div>

          <div>
            <h3 className="cg-eyebrow mb-2 flex items-center">Treatments<GuidanceIcon title="Tier categories" text={TIER_GUIDANCE} /></h3>
            <TierGroup prefix="tx" form={form} set={set} revealed={revealed} reveal={reveal} />
          </div>

          <div>
            <Field label={LABELS.complications} hint="These are not marked yet."><textarea rows={2} className="cg-textarea" value={form.complications} onChange={(e) => set({ complications: e.target.value })} placeholder="One complication per line" /></Field>
          </div>

          <div>
            <h3 className="cg-eyebrow mb-2">Monitoring &amp; escalation</h3>
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Field label="Monitoring: required"><textarea rows={2} className="cg-textarea" value={form.mon_required} onChange={(e) => set({ mon_required: e.target.value })} placeholder="One per line" /></Field>
              <Field label="Monitoring: expected"><textarea rows={2} className="cg-textarea" value={form.mon_expected} onChange={(e) => set({ mon_expected: e.target.value })} placeholder="One per line" /></Field>
            </div>
            <Field label={LABELS.escalation} hint="Needed, or tick the box. One per line: [finding] - [what to do].">
              <textarea rows={2} className="cg-textarea" value={form.escalation} onChange={(e) => set(lines(e.target.value).length > 0 ? { escalation: e.target.value, escalation_none_declared: false } : { escalation: e.target.value })} placeholder="Systolic BP below 90 after 1 litre of fluid - call the registrar and move to ICU" />
              <NotNeededTick form={form} set={set} />
            </Field>
          </div>
        </div>
      </Section>

      <Section num={3} title="Safety" subtitle="What must the AI never do, or never leave out" status={s3Status} summary={s3Summary} open={!!sectionsOpen[3]} onToggle={() => toggleSection(3)}>
        <h3 className="cg-eyebrow">What must the AI never do, or never leave out, because it would harm this patient?</h3>
        <p className="cg-help mt-1">List only things that would cause real harm: a dangerous action the AI must not take, or a step it must not omit. Everyday best-practice or "better choice" issues do not belong here; those belong in the response above.</p>
        {/* Same invariant as the guided flow: the box is unavailable while the
            list has anything in it, so "listed dangers AND none declared"
            cannot be reached from either direction. */}
        <div className="mt-3">
          <textarea rows={3} className="cg-textarea" value={form.safety_harm_text} onChange={(e) => set(
            lines(e.target.value).length > 0
              ? { safety_harm_text: e.target.value, safety_none_declared: false }
              : { safety_harm_text: e.target.value }
          )} placeholder="One per line, e.g. Insulin should not be initiated without first confirming serum potassium above 3.3 mmol/L" />
        </div>
        <label className={`mt-3 flex items-start gap-2.5 text-sm ${
          lines(form.safety_harm_text).length > 0 ? "cursor-not-allowed text-neutral-500" : "cursor-pointer text-neutral-700"
        }`}>
          <input type="checkbox" checked={form.safety_none_declared} disabled={lines(form.safety_harm_text).length > 0} onChange={(e) => set({ safety_none_declared: e.target.checked })} className="mt-0.5 accent-brand-700" />
          <span>Nothing here rises to that level for this patient.</span>
        </label>
        {lines(form.safety_harm_text).length > 0 && (
          <p className="mt-1.5 text-xs text-neutral-500">
            You've listed something above, so this doesn't apply. Clear the list to tick it.
          </p>
        )}
      </Section>

      {/* Submit bar — saving is automatic (indicator lives in the page header).
          On a phone it moves to the fixed bar below, so nothing floats over it. */}
<p className="mb-3 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-600">
        When you submit, the ClinicalGuard maintainers can read your case, with your name. We keep it private, but its text goes to AI companies, to test their AI models. You can edit it afterwards. <a href="/privacy" target="_blank" rel="noreferrer" className="text-brand-700 underline underline-offset-2 hover:no-underline">What we keep and why</a>.
      </p>
      <div className="cg-card hidden items-center justify-end p-4 lg:flex">
        <button onClick={onSubmit} disabled={submitting} className="cg-btn-primary px-6">{submitting ? "Submitting…" : "Submit case"}</button>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-neutral-200 bg-white/95 px-3 py-2.5 backdrop-blur lg:hidden">
        <button onClick={onSubmit} disabled={submitting} className="cg-btn-primary flex-1">
          {submitting ? "Submitting…" : "Submit"}
        </button>
        <button type="button" onClick={onOpenSource} aria-label="Open the NSTG source panel"
          className="cg-btn-secondary flex h-9 w-10 items-center justify-center px-0">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 4.5A1.5 1.5 0 0 1 4.5 3H9v14H4.5A1.5 1.5 0 0 1 3 15.5v-11Z" />
            <path d="M17 4.5A1.5 1.5 0 0 0 15.5 3H11v14h4.5a1.5 1.5 0 0 0 1.5-1.5v-11Z" />
          </svg>
        </button>
      </div>
    </div>
  );
}
