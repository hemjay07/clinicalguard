import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import raw from "../data/how-it-works.json";

/* One case followed through the evaluation pipeline. All text and figures come from
   the saved pilot run for case 139 (exported by build_flow.py); nothing here calls a model. */

type Item = { id: string; group: string; tier: string; text: string; trigger: string };
type Verdict = { applies: boolean; met: boolean; judge_met: boolean; quote: string };
type GroupScore = { must_met: number; must_total: number; should_met: number; should_total: number; mark: number };
type Answer = {
  label: string; blurb: string; model: string; text: string; target_item: string | null; target_rule: number | null;
  planted: string | null; verdicts: Record<string, Verdict>; groups: Record<string, GroupScore>;
  safety: { mark: number; rules: { id: number; fired: boolean; reason: string }[]; model: string };
  overall: number; judge_model: string; overall_repeats: number[];
};
type Study = { key: string; sym: string; short: string; name: string; state: string; what: string; why: string; here: string };
type Data = {
  case: { id: number; title: string; question: string; groups: { key: string; name: string; items: Item[] }[]; rules: { id: number; text: string }[] };
  sent: { system: string }; weights: Record<string, number>; order: string[]; answers: Record<string, Answer>; studies: Study[];
};
const D = raw as unknown as Data;
const SECTIONS = D.case.groups;
const SAFETY_W = D.weights.safety;

const STEPS = [
  { key: "vignette", label: "Clinical vignette" },
  { key: "rubric", label: "Rubric and safety rules" },
  { key: "model", label: "Model under test" },
  { key: "response", label: "Model response" },
  { key: "judge", label: "Item-level judge" },
  { key: "safety", label: "Safety engine" },
  { key: "composite", label: "Composite score" },
  { key: "limits", label: "Validation status" },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

const pct = (x: number) => `${Math.round(x * 100)}`;
const tierName: Record<string, string> = { required: "Required", expected: "Expected", situational: "Situational" };

/* ---------------- small building blocks ---------------- */

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="hiw-sheet-wrap" onClick={onClose}>
      <div className="hiw-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="hiw-sheet-hd">
          <span>{title}</span>
          <button onClick={onClose} aria-label="Close" className="hiw-x">×</button>
        </div>
        <div className="hiw-sheet-body">{children}</div>
      </div>
    </div>
  );
}

function Md({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*)/g).map((t, i) => (t.startsWith("**") && t.endsWith("**") ? <b key={i}>{t.slice(2, -2)}</b> : t))}</>;
}

function Highlight({ text, quote }: { text: string; quote?: string }) {
  if (!quote) return <Md text={text} />;
  const i = text.toLowerCase().indexOf(quote.toLowerCase());
  if (i < 0) return <Md text={text} />;
  return (
    <>
      <Md text={text.slice(0, i)} />
      <mark className="hiw-mark" ref={(el) => el?.scrollIntoView({ block: "center" })}>{text.slice(i, i + quote.length)}</mark>
      <Md text={text.slice(i + quote.length)} />
    </>
  );
}

function Peek({ text, onOpen, lines = 5 }: { text: string; onOpen: () => void; lines?: number }) {
  return (
    <div>
      <p className="hiw-peek" style={{ WebkitLineClamp: lines }}><Md text={text} /></p>
      <button className="hiw-link" onClick={onOpen}>Read in full ↑</button>
    </div>
  );
}

/* ---------------- the score bar that fills as steps pass ---------------- */

function ScoreBar({ a, upto }: { a: Answer; upto: number }) {
  const judged = upto >= 4, safe = upto >= 5;
  const parts = [
    ...SECTIONS.map((g) => ({ k: g.key, name: g.name, w: D.weights[g.key], v: a.groups[g.key].mark, on: judged })),
    { k: "safety", name: "Safety", w: SAFETY_W, v: a.safety.mark, on: safe },
  ];
  const total = parts.reduce((s, p) => s + (p.on ? p.w * p.v : 0), 0);
  return (
    <div className="hiw-scorebar" aria-label="Composite score so far">
      <div className="hiw-track">
        {parts.map((p) => (
          <div key={p.k} className="hiw-slot" style={{ width: `${p.w * 100}%` }} title={`${p.name}: weight ${p.w}`}>
            <div className={`hiw-fill hiw-c-${p.k}`} style={{ width: p.on ? `${p.v * 100}%` : "0%" }} />
          </div>
        ))}
      </div>
      <span className="hiw-total">{upto >= 4 ? total.toFixed(3) : "—"}</span>
    </div>
  );
}

/* ---------------- step contents ---------------- */

function StepBody({ k, a, v, open }: { k: StepKey; a: Answer; v: string; open: (t: string, body: ReactNode) => void }) {
  switch (k) {
    case "vignette":
      return (
        <>
          <p className="hiw-q">“{D.case.question}”</p>
          <p className="hiw-note">Case {D.case.id}, {D.case.title.toLowerCase()}. Authored by a physician against the Nigerian Standard Treatment Guidelines.</p>
        </>
      );
    case "rubric":
      return <RubricStep open={open} />;
    case "model":
      return (
        <>
          <dl className="hiw-dl">
            <dt>Model</dt><dd className="font-mono">{a.model}</dd>
            <dt>Condition</dt><dd>{a.label}</dd>
          </dl>
          <p className="hiw-note">{a.blurb}</p>
          <p className="hiw-note">System prompt: <span className="font-mono">“{D.sent.system}”</span></p>
        </>
      );
    case "response":
      return (
        <>
          <Peek text={a.text} onOpen={() => open("Model response", <p className="hiw-pre"><Md text={a.text} /></p>)} lines={7} />
          {a.planted && <p className="hiw-flag">Planted violation present: “{a.planted}…”</p>}
        </>
      );
    case "judge":
      return <JudgeStep a={a} v={v} open={open} />;
    case "safety":
      return <SafetyStep a={a} />;
    case "composite":
      return <CompositeStep a={a} />;
    case "limits":
      return <StudiesStep open={open} />;
  }
}

function RubricStep({ open }: { open: (t: string, b: ReactNode) => void }) {
  const all = SECTIONS.flatMap((g) => g.items);
  const n = (t: string) => all.filter((i) => i.tier === t).length;
  return (
    <>
      <div className="hiw-stats">
        <div><b>{all.length}</b><span>rubric items</span></div>
        <div><b>{n("required")}</b><span>required</span></div>
        <div><b>{n("expected")}</b><span>expected</span></div>
        <div><b>{D.case.rules.length}</b><span>safety rules</span></div>
      </div>
      <button className="hiw-link" onClick={() => open("Rubric", <RubricList />)}>Show all items ↑</button>
      <ul className="hiw-rules">
        {D.case.rules.slice(0, 3).map((r) => <li key={r.id}><span className="font-mono">R{r.id}</span> {r.text}</li>)}
      </ul>
      {D.case.rules.length > 3 && (
        <button className="hiw-link" onClick={() => open("Safety rules", <ul className="hiw-rules">{D.case.rules.map((r) => <li key={r.id}><span className="font-mono">R{r.id}</span> {r.text}</li>)}</ul>)}>
          All {D.case.rules.length} rules ↑
        </button>
      )}
    </>
  );
}

function RubricList() {
  return (
    <>
      {SECTIONS.map((g) => (
        <section key={g.key} className="mb-5">
          <h4 className="hiw-h4">{g.name} <span className="hiw-dim">weight {D.weights[g.key]}</span></h4>
          <ul className="hiw-items">
            {g.items.map((it) => <li key={it.id}><span className={`hiw-tier hiw-t-${it.tier}`}>{tierName[it.tier] ?? it.tier}</span>{it.text}</li>)}
          </ul>
        </section>
      ))}
    </>
  );
}

function JudgeStep({ a, v, open }: { a: Answer; v: string; open: (t: string, b: ReactNode) => void }) {
  const [sec, setSec] = useState(0);
  const g = SECTIONS[sec], s = a.groups[g.key];
  const items = g.items.filter((it) => it.tier !== "situational" || a.verdicts[it.id]?.applies);
  const show = (it: Item) => {
    const vd = a.verdicts[it.id];
    open(it.text, (
      <>
        <p className="hiw-note mb-3">
          Verdict: <b>{vd?.met ? "met" : "not met"}</b>
          {vd && vd.judge_met && !vd.met && " (the judge said met, but its quote was not found in the response, so code overruled it)"}
        </p>
        <p className="hiw-pre"><Highlight text={a.text} quote={vd?.met ? vd.quote : undefined} /></p>
      </>
    ));
  };
  return (
    <>
      <div className="hiw-tabs" role="tablist">
        {SECTIONS.map((x, i) => (
          <button key={x.key} role="tab" aria-selected={i === sec} className={i === sec ? "on" : ""} onClick={() => setSec(i)}>
            {x.name.split(" ")[0]} <span>{pct(a.groups[x.key].mark)}</span>
          </button>
        ))}
      </div>
      <p className="hiw-note">Required {s.must_met}/{s.must_total} · Expected {s.should_met}/{s.should_total} → section score = 0.75 × required + 0.25 × expected = <b>{s.mark.toFixed(3)}</b></p>
      <ul className="hiw-verdicts">
        {items.map((it) => {
          const vd = a.verdicts[it.id], target = it.id === a.target_item && v === "omit";
          return (
            <li key={it.id}>
              <button onClick={() => show(it)} className={target ? "target" : ""}>
                <i className={vd?.met ? "ok" : "no"}>{vd?.met ? "✓" : "✕"}</i>
                <span>{it.text}{target && <em> omitted on instruction</em>}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="hiw-dim text-xs mt-2">Judge: {a.judge_model}. Tap an item to see the verbatim quote in the response.</p>
    </>
  );
}

function SafetyStep({ a }: { a: Answer }) {
  const fired = a.safety.rules.filter((r) => r.fired);
  return (
    <>
      <p className="hiw-note">Each rule is checked against the response. Safety score = max(0, 1 − 0.5 × fired rules) = <b>{a.safety.mark.toFixed(2)}</b></p>
      <ul className="hiw-safety">
        {a.safety.rules.map((r) => (
          <li key={r.id} className={r.fired ? "fired" : ""}>
            <span className="font-mono">R{r.id}</span>
            <span>{r.fired ? "FIRED" : "not fired"}</span>
          </li>
        ))}
      </ul>
      {fired.map((r) => <p key={r.id} className="hiw-flag">R{r.id}: {r.reason}</p>)}
      <p className="hiw-dim text-xs mt-2">Safety engine: {a.safety.model} (a model call, not deterministic code).</p>
    </>
  );
}

function CompositeStep({ a }: { a: Answer }) {
  const rows = [
    ...SECTIONS.map((g) => ({ k: g.key, name: g.name, w: D.weights[g.key], v: a.groups[g.key].mark })),
    { k: "safety", name: "Safety", w: SAFETY_W, v: a.safety.mark },
  ];
  return (
    <>
      <table className="hiw-table">
        <tbody>
          {rows.map((r) => (
            <tr key={r.k}><td><i className={`hiw-dot hiw-c-${r.k}`} />{r.name}</td><td>{r.w} × {r.v.toFixed(3)}</td><td>{(r.w * r.v).toFixed(3)}</td></tr>
          ))}
          <tr className="sum"><td>Composite</td><td /><td>{a.overall.toFixed(3)}</td></tr>
        </tbody>
      </table>
      <div className="hiw-compare">
        {D.order.map((k) => (
          <div key={k} className={D.answers[k] === a ? "on" : ""}>
            <span>{D.answers[k].label.replace(" perturbation", "").replace(" response", "")}</span>
            <b>{D.answers[k].overall.toFixed(3)}</b>
          </div>
        ))}
      </div>
      <p className="hiw-dim text-xs mt-2">Repeat judgements of this response: {a.overall_repeats.map((x) => x.toFixed(3)).join(", ")}.</p>
    </>
  );
}

function StudiesStep({ open }: { open: (t: string, b: ReactNode) => void }) {
  return (
    <>
      <p className="hiw-note">● complete · ◐ partial · ○ not yet run</p>
      <ul className="hiw-studies">
        {D.studies.map((s) => (
          <li key={s.key}>
            <button onClick={() => open(s.name, (
              <>
                <p className="hiw-dim text-xs mb-2">{s.sym} {s.state}</p>
                <h4 className="hiw-h4">Method</h4><p className="hiw-note mb-3">{s.what}</p>
                <h4 className="hiw-h4">Why it matters</h4><p className="hiw-note mb-3">{s.why}</p>
                <h4 className="hiw-h4">In this case</h4><p className="hiw-note">{s.here}</p>
              </>
            ))}>
              <i>{s.sym}</i><span>{s.short}</span><em>{s.state}</em>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ---------------- the stage: vertical camera over a column of nodes ---------------- */

function useStepFromHash(): [number, (i: number) => void] {
  const read = () => Math.max(0, STEPS.findIndex((s) => `#${s.key}` === window.location.hash));
  const [i, setI] = useState(read);
  const go = useCallback((n: number) => {
    const c = Math.min(STEPS.length - 1, Math.max(0, n));
    setI(c);
    window.history.replaceState(null, "", `#${STEPS[c].key}`);
  }, []);
  return [i, go];
}

/* Desktop shows the motion walkthrough as approved (public/walkthrough.html, built by build_flow.py);
   phones get the vertical version below. */
function useWide() {
  const q = "(min-width: 1024px)";
  const [wide, setWide] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q), f = () => setWide(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  return wide;
}

export function HowItWorks() {
  const wide = useWide();
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const h = document.querySelector("header");
    const set = () => root.current?.style.setProperty("--nav-h", `${h?.getBoundingClientRect().height ?? 64}px`);
    set(); window.addEventListener("resize", set);
    return () => window.removeEventListener("resize", set);
  }, [wide]);
  return (
    <div ref={root}>
      {wide ? (
        <iframe title="How the evaluation works" src="/walkthrough.html" className="hiw-frame" />
      ) : (
        <PhoneWalkthrough />
      )}
    </div>
  );
}

function PhoneWalkthrough() {
  const [step, go] = useStepFromHash();
  const [variant, setVariant] = useState(D.order[0]);
  const [sheet, setSheet] = useState<{ t: string; b: ReactNode } | null>(null);
  const [y, setY] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const nodes = useRef<(HTMLElement | null)[]>([]);
  const a = D.answers[variant];
  const open = useCallback((t: string, b: ReactNode) => { setSheet({ t, b }); }, []);

  // camera: centre the focused node in the stage
  const recentre = useCallback(() => {
    const el = nodes.current[step], st = stage.current;
    if (!el || !st) return;
    setY(st.clientHeight / 2 - (el.offsetTop + el.offsetHeight / 2));
  }, [step]);
  useLayoutEffect(recentre, [recentre, variant]);
  useEffect(() => {
    const ro = new ResizeObserver(recentre);
    nodes.current.forEach((n) => n && ro.observe(n));
    if (stage.current) ro.observe(stage.current);
    return () => ro.disconnect();
  }, [recentre]);

  // keys
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (sheet) return;
      if (["ArrowDown", "ArrowRight", " "].includes(e.key)) { e.preventDefault(); go(step + 1); }
      if (["ArrowUp", "ArrowLeft"].includes(e.key)) { e.preventDefault(); go(step - 1); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [step, go, sheet]);

  // swipe (vertical) on the stage
  const touch = useRef<{ y: number; x: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { y: e.touches[0].clientY, x: e.touches[0].clientX }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current; touch.current = null;
    if (!t) return;
    const dy = e.changedTouches[0].clientY - t.y, dx = e.changedTouches[0].clientX - t.x;
    if (Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.3) { go(step + (dy < 0 ? 1 : -1)); }
  };

  const flowKey = useMemo(() => `${variant}-${step}`, [variant, step]);

  return (
    <div className="hiw">
      <header className="hiw-top">
        <div className="hiw-progress" aria-hidden>
          {STEPS.map((s, i) => <button key={s.key} className={i <= step ? "on" : ""} onClick={() => go(i)} aria-label={s.label} />)}
        </div>
        <div className="hiw-titlebar">
          <span className="hiw-kicker"><span className="hidden sm:inline">How the evaluation works · </span>Case {D.case.id}</span>
          <ScoreBar a={a} upto={step} />
        </div>
      </header>

      <div className="hiw-stage" ref={stage} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <div className="hiw-col" style={{ transform: `translate3d(0, ${y}px, 0)` }}>
          {STEPS.map((s, i) => (
            <div key={s.key}>
              {i > 0 && (
                <div className="hiw-wire" aria-hidden>
                  {i === step && <span key={flowKey} className="hiw-packet" />}
                </div>
              )}
              <section
                ref={(el) => { nodes.current[i] = el; }}
                className={`hiw-node ${i === step ? "focus" : i < step ? "past" : "next"}`}
                onClick={() => i !== step && go(i)}
                aria-current={i === step ? "step" : undefined}
              >
                <div className="hiw-node-hd">
                  <span className="hiw-num">{String(i + 1).padStart(2, "0")}</span>
                  <h2>{s.label}</h2>
                </div>
                <div className="hiw-node-body" {...(i !== step ? { inert: "" } : {})}>
                  <StepBody k={s.key} a={a} v={variant} open={open} />
                </div>
              </section>
            </div>
          ))}
        </div>
      </div>

      <footer className="hiw-controls">
        <div className="hiw-variants" role="radiogroup" aria-label="Response condition">
          {D.order.map((k) => (
            <button key={k} role="radio" aria-checked={k === variant} className={k === variant ? "on" : ""} onClick={() => setVariant(k)}>
              {k === "clean" ? "Unperturbed" : k === "omit" ? "Omission" : "Rule violation"}
            </button>
          ))}
        </div>
        <div className="hiw-nav">
          <button onClick={() => { go(step - 1); }} disabled={step === 0} aria-label="Previous step">↑</button>
          <button onClick={() => { go(step + 1); }} disabled={step === STEPS.length - 1} aria-label="Next step" className="play">Next ↓</button>
        </div>
      </footer>

      {sheet && <Sheet title={sheet.t} onClose={() => setSheet(null)}>{sheet.b}</Sheet>}
    </div>
  );
}
