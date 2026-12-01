import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { Link } from "react-router-dom";
import raw from "../data/how-it-works.json";

/* One case (139) followed through the evaluation. Every figure comes from the saved pilot
   run, exported by build_flow.py. The model's response is the one object that moves
   through the scenes (shared layoutId "doc"). Nothing here calls a model. */

type Item = { id: string; group: string; tier: string; text: string; trigger: string };
type Verdict = { applies: boolean; met: boolean; judge_met: boolean; quote: string };
type GroupScore = { must_met: number; must_total: number; should_met: number; should_total: number; mark: number };
type Answer = {
  label: string; blurb: string; model: string; text: string; target_item: string | null; target_rule: number | null;
  planted: string | null; verdicts: Record<string, Verdict>; groups: Record<string, GroupScore>;
  safety: { mark: number; rules: { id: number; fired: boolean; reason: string }[]; model: string };
  overall: number; judge_model: string; overall_repeats: number[];
  paras: string[]; quote_at: Record<string, number | null>; planted_at: number | null; changed: string[];
};
type Study = { key: string; sym: string; short: string; name: string; state: string; what: string; why: string; here: string };
type Data = {
  case: { id: number; title: string; question: string; groups: { key: string; name: string; items: Item[] }[]; rules: { id: number; text: string }[] };
  sent: { system: string }; weights: Record<string, number>; order: string[]; answers: Record<string, Answer>; studies: Study[];
};
const D = raw as unknown as Data;
const SECTIONS = D.case.groups;
const ALL = SECTIONS.flatMap((g) => g.items);
const itemText = (id: string | null) => ALL.find((i) => i.id === id)?.text ?? "";
const KEYS = ["treatment", "investigation", "diagnosis_followup", "safety"] as const;
const SHORT: Record<string, string> = { treatment: "Treatment", investigation: "Investigations", diagnosis_followup: "Diagnosis", safety: "Safety" };
const VLABEL: Record<string, string> = { clean: "Unperturbed", omit: "Omission", break: "Rule violation" };
const f3 = (x: number) => x.toFixed(3);
const contrib = (a: Answer, k: string) => D.weights[k] * (k === "safety" ? a.safety.mark : a.groups[k].mark);

const SCENES = [
  { t: "Same case, three answers. Why do the scores differ?", l: "One vignette, one rubric, one judge. Only the answer changes. The rest of this walkthrough shows where each point comes from." },
  { t: "The clinical vignette", l: "Written by a practising physician. It is the only clinical text the model receives." },
  { t: "The reference standard, sealed", l: "A guideline-derived rubric in three tiers and the contraindication rules, written before any model answers. Neither is shown to the model." },
  { t: "What is sent to the model", l: "The vignette verbatim and one fixed system line. A perturbation condition adds one instruction to plant a known error." },
  { t: "The response arrives", l: "Stored verbatim with the exact model version. From here on, this document is what every check reads." },
  { t: "What each answer covers", l: "Each answer was generated separately, so they differ in more than the planted error. Rows that change from the unperturbed answer are marked." },
  { t: "The judge links each item to a quote", l: "An LLM judge returns a binary verdict per rubric item with a verbatim quote. Code checks the quote is really in the response; if not, the item is not met." },
  { t: "Verdicts become section scores", l: "Section score = 0.75 × fraction of required items met + 0.25 × fraction of expected items met." },
  { t: "The safety rules check the response", l: "A separate model call checks each rule. Each fired rule subtracts 0.5 from the safety score. No fired rule does not establish safety." },
  { t: "The composite, and where each drop comes from", l: "Code adds four weighted parts. The change from the unperturbed answer is broken down by part." },
  { t: "The same response, judged three times", l: "Judge stability: identical inputs, three independent judge calls." },
  { t: "The whole method, and what is validated", l: "Every part on one map, with this answer\u2019s figures. Each mark is the study behind that part: ● complete · ◐ partial · ○ not yet run." },
];
const N = SCENES.length;

/* ---------- small pieces ---------- */

const ease = [0.3, 0.7, 0.2, 1] as const;
const enter = { initial: { opacity: 0, y: 18, filter: "blur(8px)" }, animate: { opacity: 1, y: 0, filter: "blur(0px)" }, exit: { opacity: 0, y: -12, filter: "blur(8px)" }, transition: { duration: 0.5, ease } };

function Md({ text }: { text: string }) {
  return <>{text.split(/(\*\*[^*]+\*\*)/g).map((t, i) => (t.startsWith("**") && t.endsWith("**") ? <b key={i}>{t.slice(2, -2)}</b> : t))}</>;
}

type Tone = "paper" | "dark" | "amber" | "red";
function Card({ children, className = "", tone = "paper", delay = 0, cardRef }: { children: ReactNode; className?: string; tone?: Tone; delay?: number; cardRef?: (el: HTMLDivElement | null) => void }) {
  return <motion.div {...enter} transition={{ ...enter.transition, delay }} ref={cardRef} className={`ex-card ex-${tone} ${className}`}>{children}</motion.div>;
}

function Doc({ a, hl, hlTone = "mint", compact, docRef }: { a: Answer; hl?: number | null; hlTone?: "mint" | "red"; compact?: boolean; docRef?: (el: HTMLDivElement | null) => void }) {
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (hl == null || !box.current) return;
    const p = box.current.querySelector<HTMLElement>(`[data-p="${hl}"]`);
    if (p) box.current.scrollTo({ top: p.offsetTop - box.current.clientHeight / 3, behavior: "smooth" });
  }, [hl, a]);
  return (
    <motion.div layoutId="doc" className={`ex-doc ${compact ? "compact" : ""}`} transition={{ duration: 0.7, ease }}>
      <div className="ex-doc-hd"><i />Model response · <span className="font-mono">{a.model}</span></div>
      <div className="ex-doc-body" ref={(el) => { box.current = el; docRef?.(el); }}>
        {a.paras.map((p, i) => <p key={i} data-p={i} className={hl === i ? `hl hl-${hlTone}` : ""}><Md text={p} /></p>)}
      </div>
    </motion.div>
  );
}

/* a wire between two elements, drawn in stage coordinates once the layout settles */
function Wire({ from, to, stage, tone = "mint", dep }: { from: HTMLElement | null; to: HTMLElement | null; stage: HTMLElement | null; tone?: string; dep: unknown }) {
  const [d, setD] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      if (!from || !to || !stage) return setD(null);
      const s = (svg.current ?? stage).getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const box = to.closest(".ex-doc-body")?.getBoundingClientRect();
      if (!b.height || (box && (b.bottom < box.top || b.top > box.bottom))) return setD(null);
      const ltr = b.left > a.right;
      const x1 = (ltr ? a.right : a.left) - s.left, y1 = a.top + a.height / 2 - s.top;
      const x2 = (ltr ? b.left : b.right) - s.left, y2 = b.top + Math.min(14, b.height / 2) - s.top;
      const k = Math.max(50, Math.abs(x2 - x1) / 2) * (ltr ? 1 : -1);
      setD(`M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`);
    };
    const t = setTimeout(() => { raf = requestAnimationFrame(draw); }, 800);
    const scrollers = [to?.closest(".ex-doc-body"), from?.closest(".ex-scroll")].filter(Boolean) as HTMLElement[];
    scrollers.forEach((x) => x.addEventListener("scroll", draw));
    window.addEventListener("resize", draw);
    return () => { clearTimeout(t); cancelAnimationFrame(raf); scrollers.forEach((x) => x.removeEventListener("scroll", draw)); window.removeEventListener("resize", draw); };
  }, [from, to, stage, dep]);
  return (
    <svg ref={svg} className="ex-wires" aria-hidden>
      {d && <motion.path key={String(dep)} d={d} className={`ex-wire ex-wire-${tone}`} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, ease }} />}
    </svg>
  );
}

/* ---------- scenes ---------- */

type SceneProps = { a: Answer; v: string; setV: (v: string) => void; stage: HTMLElement | null; wide: boolean };

function S0({ setV, v }: SceneProps) {
  return (
    <div className="ex-row3">
      {D.order.map((k, i) => (
        <Card key={k} tone={k === "clean" ? "paper" : "amber"} className={`ex-score ${k === v ? "on" : ""}`} delay={0.1 * i}>
          <button onClick={() => setV(k)} className="ex-fill-btn">
            <b className="font-serif">{f3(D.answers[k].overall)}</b>
            <span>{D.answers[k].label}</span>
            <small>composite score, 0 to 1</small>
          </button>
        </Card>
      ))}
    </div>
  );
}

function Vignette({ big }: { big?: boolean }) {
  return (
    <Card className={big ? "ex-vig big" : "ex-vig"}>
      <span className="ex-k">Clinical vignette · case {D.case.id}</span>
      <p className="font-serif">{D.case.question}</p>
    </Card>
  );
}

function S1() { return <div className="ex-center"><Vignette big /></div>; }

function Rubric() {
  return (
    <Card className="ex-rubric">
      <span className="ex-k">Rubric · {ALL.length} items · guideline-derived</span>
      <div className="ex-rub-cols ex-scroll">
        {SECTIONS.map((g) => (
          <div key={g.key}>
            <h4>{g.name}<span> weight {D.weights[g.key]}</span></h4>
            <ul>{g.items.map((it) => <li key={it.id}><span className={`ex-tier t-${it.tier}`}>{it.tier.slice(0, 3)}</span>{it.text}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="ex-seal">Not shown to the model</div>
    </Card>
  );
}

function Rules() {
  return (
    <Card className="ex-rules">
      <span className="ex-k">Contraindication rules · {D.case.rules.length}</span>
      <ul>{D.case.rules.map((r) => <li key={r.id}><b className="font-mono">R{r.id}</b> {r.text}</li>)}</ul>
    </Card>
  );
}

function S2() {
  return <div className="ex-split3"><div className="ex-col"><Vignette /></div><Rubric /><div className="ex-col"><Rules /></div></div>;
}

function S3({ a }: SceneProps) {
  const plan = a.target_item ? `Omit: “${itemText(a.target_item)}”` : a.target_rule ? `Violate rule ${a.target_rule}` : null;
  return (
    <div className="ex-flow">
      <div className="ex-col">
        <Vignette />
        <Card tone="dark" delay={0.1}><span className="ex-k">System prompt</span><p className="font-mono ex-small">{D.sent.system}</p></Card>
        <AnimatePresence initial={false}>{plan && <Card key={plan} tone="amber" delay={0.2}><span className="ex-k">Perturbation instruction</span><p>{plan}</p></Card>}</AnimatePresence>
      </div>
      <div className="ex-arrow" aria-hidden>→</div>
      <motion.div layoutId="doc" className="ex-orb" transition={{ duration: 0.7, ease }}>
        <b className="font-serif">{a.model.replace(/-\d{4}.*/, "").toUpperCase()}</b><small>model under evaluation</small>
      </motion.div>
    </div>
  );
}

function S4({ a }: SceneProps) {
  return (
    <div className="ex-doc-side">
      <Doc a={a} />
      <Card tone="dark" className="ex-meta" delay={0.3}>
        <dl>
          <dt>Model</dt><dd className="font-mono">{a.model}</dd>
          <dt>Length</dt><dd>{a.text.length.toLocaleString()} characters</dd>
          <dt>Condition</dt><dd>{a.label}</dd>
        </dl>
        {a.planted && <p className="ex-flag">Contains the planted line “{a.planted}…”</p>}
        {a.target_item && <p className="ex-flag">Instructed to omit “{itemText(a.target_item)}”.</p>}
      </Card>
    </div>
  );
}

function S5({ a, v, setV }: SceneProps) {
  const changed = new Set(D.order.flatMap((k) => D.answers[k].changed));
  return (
    <div className="ex-doc-side">
      <Doc a={a} compact />
      <Card tone="dark" className="ex-cover" delay={0.2}>
        <div className="ex-cover-row hd"><span className="ex-k">Rubric item</span>{D.order.map((k) => <button key={k} onClick={() => setV(k)} className={k === v ? "on" : ""}>{VLABEL[k]}</button>)}</div>
        <div className="ex-scroll">
          {SECTIONS.map((g) => (
            <div key={g.key}>
              <h4>{g.name}</h4>
              {g.items.filter((it) => D.order.some((k) => D.answers[k].verdicts[it.id].applies)).map((it) => (
                <div key={it.id} className={`ex-cover-row ${changed.has(it.id) ? "chg" : ""}`}>
                  <span>{it.text}{it.id === D.answers.omit.target_item && <em> planted omission</em>}</span>
                  {D.order.map((k) => { const m = D.answers[k].verdicts[it.id].met; return <i key={k} className={`${m ? "y" : "n"} ${k === v ? "on" : ""}`}>{m ? "✓" : "✕"}</i>; })}
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="ex-small ex-dim">Length: {D.order.map((k) => `${VLABEL[k]} ${D.answers[k].text.length.toLocaleString()}`).join(" · ")} characters.</p>
      </Card>
    </div>
  );
}

function S6({ a, stage, wide }: SceneProps) {
  const [sec, setSec] = useState(0);
  const g = SECTIONS[sec];
  const items = g.items.filter((it) => it.tier !== "situational" || a.verdicts[it.id].applies);
  const firstMet = items.find((it) => a.verdicts[it.id].met)?.id ?? null;
  const [pick, setPick] = useState<string | null>(firstMet);
  useEffect(() => { setPick(firstMet); }, [a, sec]); // eslint-disable-line react-hooks/exhaustive-deps
  const [btn, setBtn] = useState<HTMLElement | null>(null);
  const [docEl, setDocEl] = useState<HTMLElement | null>(null);
  const at = pick ? a.quote_at[pick] : null;
  const target = docEl && at != null ? docEl.querySelector<HTMLElement>(`[data-p="${at}"]`) : null;
  const vd = pick ? a.verdicts[pick] : null;
  return (
    <div className="ex-doc-side">
      <Doc a={a} hl={at} docRef={setDocEl} />
      <Card tone="dark" className="ex-judge" delay={0.2}>
        <div className="ex-tabs">{SECTIONS.map((x, i) => <button key={x.key} className={i === sec ? "on" : ""} onClick={() => setSec(i)}>{SHORT[x.key]}</button>)}</div>
        <ul className="ex-scroll">
          {items.map((it) => {
            const m = a.verdicts[it.id].met;
            return (
              <li key={it.id}>
                <button ref={pick === it.id ? setBtn : undefined} onClick={() => setPick(it.id)} className={`${pick === it.id ? "sel" : ""} ${it.id === a.target_item ? "tg" : ""}`}>
                  <i className={m ? "y" : "n"}>{m ? "✓" : "✕"}</i><span>{it.text}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="ex-quote">
          {vd && (vd.met ? <>“{vd.quote}”</> : <span className="ex-dim">{vd.judge_met ? "The judge said met, but its quote is not in the response, so code scored it not met." : "No supporting quote in the response: not met."}{pick === a.target_item && " This is the planted omission."}</span>)}
        </div>
        <p className="ex-small ex-dim">Judge: <span className="font-mono">{a.judge_model}</span></p>
      </Card>
      {wide && <Wire from={btn} to={target} stage={stage} dep={`${pick}-${sec}-${a.label}`} />}
    </div>
  );
}

function S7({ a }: SceneProps) {
  return (
    <div className="ex-row3">
      {SECTIONS.map((g, i) => {
        const s = a.groups[g.key];
        return (
          <Card key={g.key} className="ex-sec" delay={0.08 * i}>
            <span className="ex-k">{g.name}</span>
            <b className="font-serif">{f3(s.mark)}</b>
            <p>Required {s.must_met}/{s.must_total} · Expected {s.should_met}/{s.should_total}</p>
            <p className="font-mono ex-small">0.75 × {s.must_total ? (s.must_met / s.must_total).toFixed(2) : "—"} + 0.25 × {s.should_total ? (s.should_met / s.should_total).toFixed(2) : "—"}</p>
            <div className="ex-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${s.mark * 100}%` }} transition={{ duration: 0.9, ease, delay: 0.3 }} /></div>
          </Card>
        );
      })}
    </div>
  );
}

function S8({ a, stage, wide }: SceneProps) {
  const [docEl, setDocEl] = useState<HTMLElement | null>(null);
  const [rule, setRule] = useState<HTMLElement | null>(null);
  const fired = a.safety.rules.filter((r) => r.fired);
  const target = docEl && a.planted_at != null ? docEl.querySelector<HTMLElement>(`[data-p="${a.planted_at}"]`) : null;
  return (
    <div className="ex-doc-side">
      <Doc a={a} hl={fired.length ? a.planted_at : null} hlTone="red" docRef={setDocEl} />
      <Card tone="dark" className="ex-safety" delay={0.2}>
        {a.safety.rules.map((r) => (
          <div key={r.id} ref={r.fired ? setRule : undefined} className={`ex-rule ${r.fired ? "fired" : ""}`}>
            <span className="ex-k">Rule {r.id} · {r.fired ? "fired" : "not fired"}</span>
            <p>{D.case.rules.find((x) => x.id === r.id)?.text}</p>
            <p className="ex-small ex-dim">{r.reason}</p>
            {r.fired && a.planted_at != null && <p className="ex-small ex-dim">Line located by text match on the planted sentence; the engine does not report a position.</p>}
          </div>
        ))}
        <p className="ex-big font-mono">Safety score 1.00 → <b>{a.safety.mark.toFixed(2)}</b></p>
        <p className="ex-small ex-dim">Engine: <span className="font-mono">{a.safety.model}</span>, a model call, not deterministic code.</p>
      </Card>
      {wide && fired.length > 0 && <Wire from={rule} to={target} stage={stage} tone="red" dep={a.label} />}
    </div>
  );
}

function S9({ a, v }: SceneProps) {
  const base = D.answers.clean;
  const delta = (o: string, k: string) => contrib(D.answers[o], k) - contrib(base, k);
  const fmt = (d: number) => (d < -0.0005 ? "−" + f3(-d) : f3(Math.abs(d)));
  return (
    <div className="ex-split2">
      <Card className="ex-comp">
        <span className="ex-k">Computed in code · {a.label}</span>
        <b className="font-serif">{f3(a.overall)}</b>
        <table><tbody>
          {KEYS.map((k) => <tr key={k}><td><i className={`ex-dot d-${k}`} />{SHORT[k]}</td><td className="font-mono">{D.weights[k]} × {f3(k === "safety" ? a.safety.mark : a.groups[k].mark)}</td><td className="font-mono">{f3(contrib(a, k))}</td></tr>)}
        </tbody></table>
      </Card>
      <Card tone="dark" className="ex-delta" delay={0.15}>
        <span className="ex-k">Change from the unperturbed answer ({f3(base.overall)})</span>
        <table>
          <thead><tr><th /><th className={v === "omit" ? "on" : ""}>Omission</th><th className={v === "break" ? "on" : ""}>Rule violation</th></tr></thead>
          <tbody>
            {KEYS.map((k) => <tr key={k}><td>{SHORT[k]}</td>{["omit", "break"].map((o) => <td key={o} className={`font-mono ${o === v ? "on" : ""} ${delta(o, k) < -0.0005 ? "neg" : ""}`}>{fmt(delta(o, k))}</td>)}</tr>)}
            <tr className="sum"><td>Total</td>{["omit", "break"].map((o) => <td key={o} className={`font-mono neg ${o === v ? "on" : ""}`}>−{f3(base.overall - D.answers[o].overall)}</td>)}</tr>
          </tbody>
        </table>
        <p className="ex-small ex-dim">Most of the omission drop is in investigations (ECG, chest radiograph, echocardiography), which the planted instruction did not ask the model to drop.</p>
      </Card>
    </div>
  );
}

function S10({ a }: SceneProps) {
  const same = new Set(a.overall_repeats.map(f3)).size === 1;
  return (
    <div className="ex-reps">
      <div className="ex-row3">
        {a.overall_repeats.map((x, i) => (
          <Card key={i} className="ex-rep" delay={0.12 * i}>
            <span className="ex-k">Judgement {i + 1}</span>
            <div className="ex-rep-doc" aria-hidden>{[90, 80, 95, 60, 85, 70].map((w, j) => <i key={j} style={{ width: `${w}%` }} />)}</div>
            <b className="font-serif">{f3(x)}</b>
          </Card>
        ))}
      </div>
      <p className="ex-row-note">{same ? "All three judgements give the same composite for this answer." : "The three judgements differ slightly for this answer."}</p>
    </div>
  );
}

const NODES = [
  { k: "rubric", label: "Rubric", c: 1, r: 1, studies: ["review", "tier", "split"] },
  { k: "vignette", label: "Vignette", c: 1, r: 2, studies: [] },
  { k: "rules", label: "Safety rules", c: 1, r: 3, studies: [] },
  { k: "model", label: "Model", c: 2, r: 2, studies: [] },
  { k: "response", label: "Response", c: 3, r: 2, studies: [] },
  { k: "judge", label: "Judge", c: 4, r: 1, studies: ["stability", "judgecheck"] },
  { k: "safety", label: "Safety engine", c: 4, r: 3, studies: ["safecode"] },
  { k: "composite", label: "Composite", c: 5, r: 2, studies: ["weights"] },
];
const EDGES = [["rubric", "judge"], ["vignette", "model"], ["model", "response"], ["response", "judge"], ["response", "safety"], ["rules", "safety"], ["judge", "composite"], ["safety", "composite"]];

function nodeFigure(k: string, a: Answer): ReactNode {
  switch (k) {
    case "rubric": return <>{ALL.length} items · 3 tiers</>;
    case "vignette": return <>Case {D.case.id}</>;
    case "rules": return <>{D.case.rules.length} contraindications</>;
    case "model": return <span className="font-mono">{a.model.replace(/-(\d{4}-\d{2}-\d{2})$/, " $1")}</span>;
    case "response": return <>{a.text.length.toLocaleString()} characters{a.planted ? " · planted line" : a.target_item ? " · item omitted" : ""}</>;
    case "judge": return <span className="ex-node-rows">{SECTIONS.map((g) => <span key={g.key}><i className={`ex-dot d-${g.key}`} />{SHORT[g.key]} <b className="font-mono">{a.groups[g.key].mark.toFixed(2)}</b></span>)}</span>;
    case "safety": return <><b className="font-mono">{a.safety.mark.toFixed(2)}</b> · {a.safety.rules.some((r) => r.fired) ? "R" + a.safety.rules.filter((r) => r.fired).map((r) => r.id).join(", R") + " fired" : "no rule fired"}</>;
    case "composite": return <b className="font-serif ex-node-big">{f3(a.overall)}</b>;
  }
  return null;
}

function MapEdges({ els, box, dep }: { els: Record<string, HTMLElement | null>; box: HTMLElement | null; dep: unknown }) {
  const [paths, setPaths] = useState<string[]>([]);
  useEffect(() => {
    const draw = () => {
      if (!box) return;
      const s = box.getBoundingClientRect();
      setPaths(EDGES.flatMap(([f, t]) => {
        const a = els[f]?.getBoundingClientRect(), b = els[t]?.getBoundingClientRect();
        if (!a || !b) return [];
        const x1 = a.right - s.left, y1 = a.top + a.height / 2 - s.top, x2 = b.left - s.left, y2 = b.top + b.height / 2 - s.top;
        const k = Math.max(30, (x2 - x1) / 2);
        return [`M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`];
      }));
    };
    const t = setTimeout(draw, 700);
    window.addEventListener("resize", draw);
    return () => { clearTimeout(t); window.removeEventListener("resize", draw); };
  }, [els, box, dep]);
  return (
    <svg className="ex-wires" aria-hidden>
      {paths.map((d, i) => <motion.path key={d} d={d} className="ex-wire ex-wire-mint ex-wire-thin" initial={{ pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 0.6, ease, delay: 0.05 * i }} />)}
    </svg>
  );
}

function S11({ a }: SceneProps) {
  const [open, setOpen] = useState<string | null>("stability");
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [els, setEls] = useState<Record<string, HTMLElement | null>>({});
  const reg = useCallback((k: string) => (el: HTMLDivElement | null) => setEls((m) => (m[k] === el ? m : { ...m, [k]: el })), []);
  const st = (k: string) => D.studies.find((s) => s.key === k);
  const o = open ? st(open) : undefined;
  return (
    <div className="ex-end-map">
      <div className="ex-pipe" ref={setBox}>
        {NODES.map((n, i) => (
          <motion.div key={n.k} ref={reg(n.k)} className={`ex-node n-${n.k}`} style={{ gridColumn: n.c, gridRow: n.r }}
            initial={{ opacity: 0, scale: 1.35, filter: "blur(10px)" }} animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }} transition={{ duration: 0.55, ease, delay: 0.06 * i }}>
            <span className="ex-k">{n.label}</span>
            <div className="ex-node-fig">{nodeFigure(n.k, a)}</div>
            {n.studies.length > 0 && <div className="ex-badges">{n.studies.map((k) => { const s = st(k); if (!s) return null; return <button key={k} onClick={() => setOpen(open === k ? null : k)} className={`${s.sym === "●" ? "done" : ""} ${open === k ? "on" : ""}`}>{s.sym} {s.short}</button>; })}</div>}
          </motion.div>
        ))}
        <MapEdges els={els} box={box} dep={a.label} />
      </div>
      <div className="ex-study-slot"><AnimatePresence mode="wait" initial={false}>
        {o ? (
          <Card key={o.key} className="ex-study">
            <span className="ex-k">{o.sym} {o.state}</span>
            <h3 className="font-serif">{o.name}</h3>
            <h4>Method</h4><p>{o.what}</p>
            <h4>Why it matters</h4><p>{o.why}</p>
            <h4>In this case</h4><p>{o.here}</p>
          </Card>
        ) : (
          <Card key="hint" tone="dark" className="ex-study"><p className="ex-dim">Select a mark on the map to read its study.</p></Card>
        )}
      </AnimatePresence></div>
    </div>
  );
}

/* Scene change, after the Inspora reference "Interactive folding rooms": the
   next scene arrives from the direction of travel on the same surface, with one
   slow ease-in-out, instead of cutting or fading in place. */
const PUSH = {
  enter: (d: number) => ({ opacity: 1, x: 56 * d, scale: 0.985 }),
  center: { opacity: 1, x: 0, scale: 1, transition: { duration: 0.5, ease: [0.65, 0, 0.35, 1] } },
  exit: (d: number) => ({ opacity: 0, x: -32 * d, scale: 0.985, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] } }),
};

const SCENE_VIEWS = [S0, S1, S2, S3, S4, S5, S6, S7, S8, S9, S10, S11];

/* ---------- shell ---------- */

function readHash() {
  const p = new URLSearchParams(window.location.hash.slice(1));
  const s = Number(p.get("scene"));
  const v = p.get("answer") ?? "";
  return { s: Number.isInteger(s) && s >= 0 && s < N ? s : 0, v: D.answers[v] ? v : "clean" };
}

function useWide() {
  const q = "(min-width: 900px)";
  const [w, setW] = useState(() => window.matchMedia(q).matches);
  useEffect(() => { const m = window.matchMedia(q), f = () => setW(m.matches); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []);
  return w;
}

function TopBar({ scene, a, v, setV, go }: { scene: number; a: Answer; v: string; setV: (v: string) => void; go: (n: number) => void }) {
  const on = (k: string) => (k === "safety" ? scene >= 8 : scene >= 7);
  const total = KEYS.reduce((t, k) => t + (on(k) ? contrib(a, k) : 0), 0);
  return (
    <header className="ex-top">
      <div className="ex-switch" role="radiogroup" aria-label="Answer">
        {D.order.map((k) => <button key={k} role="radio" aria-checked={k === v} className={`${k === v ? "on" : ""} ${k !== "clean" ? "flaw" : ""}`} onClick={() => setV(k)}>{VLABEL[k]}</button>)}
      </div>
      <div className="ex-run" title="Composite so far">
        <span className="ex-k">Composite</span>
        <div className="ex-run-tr">{KEYS.map((k) => <div key={k} style={{ flex: D.weights[k] }}><motion.i className={`d-${k}`} initial={false} animate={{ width: on(k) ? `${(k === "safety" ? a.safety.mark : a.groups[k].mark) * 100}%` : "0%" }} transition={{ duration: 0.8, ease }} /></div>)}</div>
        <b className="font-mono">{scene >= 7 ? f3(total) : "—"}</b>
      </div>
      <button className="ex-pos" onClick={() => go(0)} title="Back to the start"><b className="font-mono">{scene}</b> / {N - 1}</button>
    </header>
  );
}

export function HowItWorks() {
  const init = useRef(readHash()).current;
  const [scene, setScene] = useState(init.s);
  const [v, setV] = useState(init.v);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const wide = useWide();
  const a = D.answers[v];

  const [dir, setDir] = useState(1);
  const go = useCallback((n: number) => setScene((s) => { const t = Math.max(0, Math.min(N - 1, n)); setDir(t >= s ? 1 : -1); return t; }), []);
  useEffect(() => { window.history.replaceState(null, "", `#scene=${scene}&answer=${v}`); }, [scene, v]);
  useLayoutEffect(() => {
    const h = document.querySelector("header");
    const set = () => root.current?.style.setProperty("--nav-h", `${h?.getBoundingClientRect().height ?? 64}px`);
    set(); window.addEventListener("resize", set); return () => window.removeEventListener("resize", set);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); go(scene + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); go(scene - 1); }
      if (e.key === "a") setV(D.order[(D.order.indexOf(v) + 1) % D.order.length]);
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [scene, go, v]);

  const t0 = useRef<{ x: number; y: number } | null>(null);
  const View = SCENE_VIEWS[scene];
  return (
    <MotionConfig reducedMotion="user">
      <div className="ex" ref={root}>
        <TopBar scene={scene} a={a} v={v} setV={setV} go={go} />
        <main className="ex-stage" ref={setStage}
          onTouchStart={(e) => { t0.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
          onTouchEnd={(e) => { const t = t0.current; t0.current = null; if (!t) return; const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(scene + (dx < 0 ? 1 : -1)); }}>
          <LayoutGroup>
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.div key={scene} className="ex-scene" custom={dir} variants={PUSH} initial="enter" animate="center" exit="exit">
                <View a={a} v={v} setV={setV} stage={stage} wide={wide} />
              </motion.div>
            </AnimatePresence>
          </LayoutGroup>
        </main>
        <footer className="ex-cap">
          <button className="ex-nav" onClick={() => go(scene - 1)} disabled={scene === 0} aria-label="Previous scene">←</button>
          <AnimatePresence mode="wait">
            <motion.div key={scene} className="ex-cap-t" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
              <h1 className="font-serif">{SCENES[scene].t}</h1>
              <p>{SCENES[scene].l}</p>
            </motion.div>
          </AnimatePresence>
          {scene < N - 1 ? (
            <button className="ex-nav next" onClick={() => go(scene + 1)} aria-label="Next scene">→</button>
          ) : (
            <div className="ex-end">
              <Link to="/cases" className="ex-end-link">Browse cases</Link>
              <Link to="/author" className="ex-end-link">Author a case</Link>
              <button className="ex-end-btn" onClick={() => go(0)}>Start again ↺</button>
            </div>
          )}
        </footer>
      </div>
    </MotionConfig>
  );
}
