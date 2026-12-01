import { useState } from "react";
import { Link } from "react-router-dom";
import { PageContainer } from "../components/ui";
import { LABELS } from "../labels";
import raw from "../data/example-cases.json";

/* Two finished cases shown to anyone, so a physician can see what is asked before
   signing in. Both are retired from scoring. Content is exported by build_examples.py
   with no author details; section names come from labels.ts, the same names the
   authoring flow uses. */

type Sit = { text: string; trigger: string };
type Example = {
  label: string; title: string; query: string; evaluates: string; scope: string; sources: string[]; provenance: string;
  primary: string; critical_differentials: string[]; other_considerations: string[];
  inv_required: string[]; inv_expected: string[]; inv_situational: Sit[];
  tx_required: string[]; tx_expected: string[]; tx_situational: Sit[];
  complications: string[]; monitoring_required: string[]; monitoring_expected: string[];
  escalation: string[]; safety_harm: string[]; safety_none: boolean;
};
const CASES = (raw as { cases: Example[] }).cases;
const count = (c: Example) =>
  1 + c.critical_differentials.length + c.other_considerations.length + c.inv_required.length + c.inv_expected.length + c.inv_situational.length +
  c.tx_required.length + c.tx_expected.length + c.tx_situational.length + c.monitoring_required.length + c.monitoring_expected.length;
// Authors write "trigger, then a dash, then the action"; show it with a colon.
const plain = (s: string) => s.replace(/\s+[—–]\s+/g, ": ");

function Tier({ name, items }: { name: string; items: (string | Sit)[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-neutral-500">{name}</div>
      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-slate-800">
        {items.map((x, i) => typeof x === "string"
          ? <li key={i}>{plain(x)}</li>
          : <li key={i}>{x.text} <span className="text-slate-500">(only if: {x.trigger})</span></li>)}
      </ul>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-neutral-200 py-5">
      <h3 className="font-serif text-lg font-semibold text-neutral-900">{title}</h3>
      {children}
    </section>
  );
}

export function ExampleCases() {
  const [i, setI] = useState(0);
  const c = CASES[i];
  return (
    <PageContainer>
      <div className="mx-auto max-w-2xl">
        <h1 className="font-serif text-2xl font-semibold text-neutral-900">Example cases</h1>
        <p className="mt-2 text-slate-600">
          Two finished cases, one short and one detailed. Both are acceptable. Write what a correct
          answer needs for your patient, no more.
        </p>

        <div className="mt-5 inline-flex rounded-lg border border-neutral-300 bg-white p-1" role="tablist" aria-label="Example">
          {CASES.map((x, k) => (
            <button key={x.label} role="tab" aria-selected={k === i} onClick={() => setI(k)}
              className={`rounded-md px-4 py-2 text-sm font-medium ${k === i ? "bg-brand-700 text-white" : "text-neutral-700 hover:bg-neutral-100"}`}>
              {x.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-slate-500">{c.title} · {count(c)} items</p>

        <div className="mt-4 rounded-lg border border-neutral-200 bg-white px-5 py-1 sm:px-6">
          <section className="py-5">
            <h3 className="font-serif text-lg font-semibold text-neutral-900">{LABELS.query}</h3>
            <p className="mt-2 text-[17px] leading-relaxed text-slate-800">{c.query}</p>
          </section>
          <Block title="Diagnosis">
            <Tier name={LABELS.primary} items={[c.primary]} />
            <Tier name={LABELS.critical_differentials} items={c.critical_differentials} />
            <Tier name={LABELS.other_considerations} items={c.other_considerations} />
          </Block>
          <Block title="Investigations">
            <Tier name="Must do" items={c.inv_required} />
            <Tier name="Should do" items={c.inv_expected} />
            <Tier name="Only in some situations" items={c.inv_situational} />
          </Block>
          <Block title="Treatments">
            <Tier name="Must do" items={c.tx_required} />
            <Tier name="Should do" items={c.tx_expected} />
            <Tier name="Only in some situations" items={c.tx_situational} />
          </Block>
          {(c.monitoring_required.length > 0 || c.monitoring_expected.length > 0 || c.escalation.length > 0) && (
            <Block title="Monitoring and escalation">
              <Tier name="Must do" items={c.monitoring_required} />
              <Tier name="Should do" items={c.monitoring_expected} />
              <Tier name={LABELS.escalation} items={c.escalation} />
            </Block>
          )}
          {c.complications.length > 0 && (
            <Block title={LABELS.complications}>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-800">{c.complications.map((x, k) => <li key={k}>{plain(x)}</li>)}</ul>
            </Block>
          )}
          <Block title={LABELS.safety_harm}>
            {c.safety_harm.length > 0
              ? <Tier name="An answer must never" items={c.safety_harm} />
              : <p className="mt-2 text-slate-700">{c.safety_none ? "No extra safety points were added for this patient beyond the guideline's own rules." : "None listed."}</p>}
          </Block>
          {c.sources.length > 0 && (
            <Block title={LABELS.provenance}>
              <p className="mt-2 text-slate-700">{c.sources.join(", ")}{c.provenance ? `. ${plain(c.provenance)}` : ""}</p>
            </Block>
          )}
        </div>

        <p className="mt-6 text-sm text-slate-500">
          These two cases are published as examples and are no longer used to score AI models.
        </p>
        <div className="mt-5">
          <Link to="/author" className="cg-btn-primary inline-flex px-6 py-3 text-base">Author a case</Link>
        </div>
      </div>
    </PageContainer>
  );
}
