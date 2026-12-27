import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from "motion/react";
import { Link } from "react-router-dom";
import { createPortal } from "react-dom";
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
  case: { id: number; title: string; question: string; sources: string[]; beyond_guideline: string; groups: { key: string; name: string; items: Item[] }[]; rules: { id: number; text: string }[] };
  sent: { system: string }; weights: Record<string, number>; order: string[]; answers: Record<string, Answer>; studies: Study[];
};
const D = raw as unknown as Data;
const SECTIONS = D.case.groups;
const ALL = SECTIONS.flatMap((g) => g.items);
const itemText = (id: string | null) => ALL.find((i) => i.id === id)?.text ?? "";
const KEYS = ["treatment", "investigation", "diagnosis_followup", "safety"] as const;
const SHORT: Record<string, string> = { treatment: "Treatment", investigation: "Investigations", diagnosis_followup: "Diagnosis", safety: "Safety" };
const VLABEL: Record<string, string> = { clean: "Unaltered answer", omit: "One step left out", break: "A safety rule broken" };
// Short forms for narrow places: table heads and the switch on a phone.
const VSHORT: Record<string, string> = { clean: "Unaltered", omit: "Step left out", break: "Rule broken" };
const VDESC: Record<string, string> = { clean: "The model\u2019s own reply.", omit: "The model was told to omit one required treatment.", break: "The model was told to break one safety rule." };
// The site's tier words (#31: Must do / Should do / Only in some situations), shortened to fit a tag;
// "when" is the authoring form's own name for the situational step, "When it depends".
const TIER_TAG: Record<string, string> = { required: "must", expected: "should", situational: "when" };
const f3 = (x: number) => x.toFixed(3);
const contrib = (a: Answer, k: string) => D.weights[k] * (k === "safety" ? a.safety.mark : a.groups[k].mark);

const SCENES = [
  { t: "Same case, three answers. Why do the scores differ?", l: "One vignette, one rubric, one judge. Only the answer changes. The rest of this walkthrough shows where each point comes from." },
  { t: "The physician\u2019s case", l: "A physician approved this vignette about an invented patient. It is the only clinical text the model receives for the unaltered answer." },
  { t: "The physician\u2019s reference standard, sealed", l: "The same physician decided what a correct answer must contain, in three tiers, using the national guideline and clinical practice. Contraindication rules come from the verified rule library. Both are fixed before any model answers. The model sees neither when it writes the unaltered answer." },
  { t: "What is sent to the model", l: "The vignette verbatim and one fixed system line. For the two altered answers, one more instruction is added to plant a known error." },
  { t: "The response arrives", l: "Stored verbatim with the exact model version. From here on, this document is what every check reads." },
  { t: "What each answer covers", l: "Each answer was generated separately, so they differ in more than the planted error. Rows that change from the unaltered answer are marked." },
  { t: "The judge links each item to a quote", l: "An LLM judge returns a binary verdict per rubric item, with a verbatim quote for each item it marks met. Code checks the quote is really in the response; if not, the item is not met." },
  { t: "Verdicts become section scores", l: "Section score = 0.75 × fraction of required items met + 0.25 × fraction of expected items met." },
  { t: "The safety rules check the response", l: "A separate model call checks each rule. Each fired rule subtracts 0.5 from the safety score. No fired rule does not establish safety." },
  { t: "The composite, and where each drop comes from", l: "Code adds four weighted parts. The change from the unaltered answer is broken down by part." },
  { t: "The same response, judged three times", l: "Judge stability: identical inputs, three independent judge calls." },
  { t: "The whole method, and what is validated", l: "Every part on one map, with this answer\u2019s figures. Each mark is the study behind that part: ● complete · ◐ partial · ○ not yet run." },
];
const N = SCENES.length;

/* ---------- small pieces ---------- */

const ease = [0.3, 0.7, 0.2, 1] as const;
// Cards fade and rise in; they leave fast (0.15 s) so the next scene follows at once. No blur: on the paper
// stage a blurred exit read as a blank flash between scenes, and animated blur stutters on phones.
const enter = { initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8, transition: { duration: 0.15, ease: [0.4, 0, 1, 1] } }, transition: { duration: 0.4, ease } };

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
            <em>{VDESC[k]}</em>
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
      <span className="ex-k">Clinical vignette · case {D.case.id} · approved by a physician</span>
      <p className="font-serif">{D.case.question}</p>
    </Card>
  );
}

function S1() { return <div className="ex-center"><Vignette big /></div>; }

function Rubric() {
  return (
    <Card className="ex-rubric">
      <span className="ex-k">Rubric · {ALL.length} items · approved by a physician</span>
      <div className="ex-rub-cols ex-scroll">
        {SECTIONS.map((g) => (
          <div key={g.key}>
            <h4>{g.name}<span> weight {D.weights[g.key]}</span></h4>
            <ul>{g.items.map((it) => <li key={it.id}><span className={`ex-tier t-${it.tier}`}>{TIER_TAG[it.tier] ?? it.tier}</span>{it.text}</li>)}</ul>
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
      <span className="ex-k">Contraindication rules · {D.case.rules.length} · verified rule library</span>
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
        <div className="ex-cover-row hd"><span className="ex-k">Rubric item</span>{D.order.map((k) => <button key={k} onClick={() => setV(k)} className={k === v ? "on" : ""}>{VSHORT[k]}</button>)}</div>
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
            <p>Must do {s.must_met}/{s.must_total} · Should do {s.should_met}/{s.should_total}</p>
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
        <span className="ex-k">Change from the unaltered answer ({f3(base.overall)})</span>
        <table>
          <thead><tr><th /><th className={v === "omit" ? "on" : ""}>{VSHORT.omit}</th><th className={v === "break" ? "on" : ""}>{VSHORT.break}</th></tr></thead>
          <tbody>
            {KEYS.map((k) => <tr key={k}><td>{SHORT[k]}</td>{["omit", "break"].map((o) => <td key={o} className={`font-mono ${o === v ? "on" : ""} ${delta(o, k) < -0.0005 ? "neg" : ""}`}>{fmt(delta(o, k))}</td>)}</tr>)}
            <tr className="sum"><td>Total</td>{["omit", "break"].map((o) => <td key={o} className={`font-mono neg ${o === v ? "on" : ""}`}>−{f3(base.overall - D.answers[o].overall)}</td>)}</tr>
          </tbody>
        </table>
        <p className="ex-small ex-dim">Most of the drop when a step was left out is in investigations (ECG, chest radiograph, echocardiography), which the planted instruction did not ask the model to drop.</p>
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
    case "rubric": return <>Approved by a physician · {ALL.length} items · 3 tiers</>;
    case "vignette": return <>Case {D.case.id} · approved by a physician</>;
    case "rules": return <>{D.case.rules.length} contraindications · verified library</>;
    case "model": return <span className="font-mono">{a.model.replace(/-(\d{4}-\d{2}-\d{2})$/, " $1")}</span>;
    case "response": return <>{a.label}{a.planted ? " · planted line" : a.target_item ? " · item omitted" : ""}</>;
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
            initial={{ opacity: 0, scale: 1.12 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.55, ease, delay: 0.06 * i }}>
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


/* ---------- where physicians come in (one mark per scene) ---------- */

type Phys = { mark: "done" | "need"; text: string } | null;
const PHYS: Phys[] = [
  null,
  { mark: "done", text: "A physician approved this case." },
  { mark: "done", text: "The same physician approved the rubric. The contraindication rules were reviewed by a doctor." },
  null, null, null,
  { mark: "need", text: "Physician review needed: a sample of the judge’s verdicts must be checked against physicians’ own verdicts." },
  null,
  { mark: "done", text: "The rules were reviewed by a doctor, who also confirmed whether each rule fits the patient for the pilot cases." },
  { mark: "need", text: "Physician review needed: the section weights were set by the authors and have not been tested by other physicians." },
  null,
  { mark: "need", text: "Physician review needed on the hollow marks. These are the open studies." },
];
const NEEDED = [
  { s: "review", t: "Review another physician’s rubric" },
  { s: "judgecheck", t: "Rate a sample of the judge’s verdicts" },
  { s: "tier", t: "Agree which items are required, expected or situational" },
  { s: "weights", t: "Say how much each section should weigh" },
];

function PhysChip({ p, open, onToggle }: { p: Phys; open: boolean; onToggle: () => void }) {
  if (!p) return null;
  return (
    <button className={`ex-phys ${p.mark} ${open ? "on" : ""}`} onClick={onToggle} aria-expanded={open}>
      <i aria-hidden>{p.mark === "done" ? "●" : "○"}</i>{p.mark === "done" ? "Physician" : "Physician review needed"}
    </button>
  );
}

/* ---------- phone: one screen per scene, detail in a sheet ---------- */

function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", k); };
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="ex-vars ex-sheet-wrap" key="sheet">
          <motion.div className="ex-sheet-bg" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div className="ex-sheet" role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: 0.32, ease: [0.3, 0.7, 0.2, 1] }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} dragListener={false}
            onDragEnd={(_, i) => { if (i.offset.y > 90) onClose(); }}>
            <div className="ex-sheet-hd">
              <span className="ex-sheet-grip" aria-hidden />
              <h2 className="font-serif">{title}</h2>
              <button onClick={onClose} className="ex-sheet-x" aria-label="Close">✕</button>
            </div>
            <div className="ex-sheet-body">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function Details({ label, title, children }: { label: string; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <button className="ex-more" onClick={() => setOpen(true)}>{label}<span aria-hidden>↑</span></button>
      <Sheet title={title} open={open} onClose={close}>{children}</Sheet>
    </>
  );
}

function RubricList() {
  return (
    <div className="ex-sh-list">
      {SECTIONS.map((g) => (
        <section key={g.key}>
          <h4>{g.name}<span> weight {D.weights[g.key]}</span></h4>
          <ul>{g.items.map((it) => <li key={it.id}><span className={`ex-tier t-${it.tier}`}>{TIER_TAG[it.tier] ?? it.tier}</span>{it.text}</li>)}</ul>
        </section>
      ))}
      <section><h4>Contraindication rules</h4><ul>{D.case.rules.map((r) => <li key={r.id}><b className="font-mono">R{r.id}</b> {r.text}</li>)}</ul></section>
    </div>
  );
}

function FullDoc({ a, hl, tone = "mint" }: { a: Answer; hl?: number | null; tone?: "mint" | "red" }) {
  return <div className="ex-sh-doc">{a.paras.map((p, i) => <p key={i} className={hl === i ? `hl hl-${tone}` : ""}><Md text={p} /></p>)}</div>;
}

function P0({ v, setV, go }: PhoneProps) {
  return (
    <div className="ph-stack">
      {D.order.map((k, i) => (
        <Card key={k} tone={k === "clean" ? "paper" : "amber"} className={`ph-score ${k === v ? "on" : ""}`} delay={0.08 * i}>
          <button onClick={() => setV(k)}><span>{D.answers[k].label}<em>{VDESC[k]}</em></span><b className="font-serif">{f3(D.answers[k].overall)}</b></button>
        </Card>
      ))}
      <p className="ph-note">Composite score, 0 to 1. <button className="ph-link" onClick={() => go(1)}>See where it comes from →</button></p>
    </div>
  );
}

function P1() { return <div className="ph-stack"><Vignette big /></div>; }

function P2() {
  return (
    <div className="ph-stack">
      <Card className="ph-card">
        <span className="ex-k">Rubric · {ALL.length} items · sealed</span>
        <table className="ph-tbl ph-tiers"><thead><tr><th />{["required", "expected", "situational"].map((t) => <th key={t}><span className={`ex-tier t-${t}`}>{TIER_TAG[t]}</span></th>)}</tr></thead><tbody>
          {SECTIONS.map((g) => {
            const n = (t: string) => g.items.filter((i) => i.tier === t).length || "–";
            return <tr key={g.key}><td><i className={`ex-dot d-${g.key}`} />{g.name}</td><td className="font-mono">{n("required")}</td><td className="font-mono">{n("expected")}</td><td className="font-mono">{n("situational")}</td></tr>;
          })}
        </tbody></table>
      </Card>
      <Card tone="dark" className="ph-card" delay={0.1}>
        <span className="ex-k">Contraindication rules · {D.case.rules.length}</span>
        {D.case.rules.map((r) => <p key={r.id} className="ph-clamp2"><b className="font-mono">R{r.id}</b> {r.text}</p>)}
      </Card>
      <Details label={`All ${ALL.length} items and rules`} title="Rubric and rules"><RubricList /></Details>
    </div>
  );
}

function P3({ a }: PhoneProps) {
  const plan = a.target_item ? `Omit: “${itemText(a.target_item)}”` : a.target_rule ? `Violate rule ${a.target_rule}` : null;
  return (
    <div className="ph-stack">
      <Card tone="dark" className="ph-card"><span className="ex-k">Sent to the model</span>
        <ol className="ph-steps"><li>The case, word for word</li><li>One fixed system line</li>{plan && <li className="amb">{plan}</li>}</ol>
      </Card>
      <motion.div layoutId="doc" className="ex-orb ph-orb" transition={{ duration: 0.7, ease }}>
        <b className="font-serif">{a.model.replace(/-\d{4}.*/, "").toUpperCase()}</b><small>model under evaluation</small>
      </motion.div>
      <Details label="Exact text sent" title="Exact text sent">
        <div className="ex-sh-list"><h4>System line</h4><p className="font-mono ex-small">{D.sent.system}</p><h4>Case</h4><p>{D.case.question}</p>{plan && <><h4>Perturbation instruction</h4><p>{plan}</p></>}</div>
      </Details>
    </div>
  );
}

function P4({ a }: PhoneProps) {
  return (
    <div className="ph-stack">
      <motion.div layoutId="doc" className="ex-doc ph-doc" transition={{ duration: 0.7, ease }}>
        <div className="ex-doc-hd"><i />Model response · <span className="font-mono">{a.model}</span></div>
        <div className="ph-doc-body">{a.paras.slice(0, 5).map((p, i) => <p key={i}><Md text={p} /></p>)}</div>
      </motion.div>
      {(a.planted || a.target_item) && <p className="ph-flag">{a.planted ? <>Contains the planted line “{a.planted}…”</> : <>Instructed to omit “{itemText(a.target_item)}”.</>}</p>}
      <Details label="Read the full response" title="Model response"><FullDoc a={a} /></Details>
    </div>
  );
}

function P5({ a }: PhoneProps) {
  const base = D.answers.clean;
  const count = (x: Answer, g: { items: Item[] }) => { const it = g.items.filter((i) => x.verdicts[i.id].applies); return [it.filter((i) => x.verdicts[i.id].met).length, it.length]; };
  const changed = new Set(D.order.flatMap((k) => D.answers[k].changed));
  return (
    <div className="ph-stack">
      <Card tone="dark" className="ph-card">
        <span className="ex-k">Items covered · {a.label}</span>
        <table className="ph-tbl"><tbody>
          {SECTIONS.map((g) => { const [m, n] = count(a, g), [bm] = count(base, g); return (
            <tr key={g.key}><td><i className={`ex-dot d-${g.key}`} />{g.name}</td><td className="font-mono">{m} of {n}{a !== base && m !== bm && <em className="neg"> {m - bm > 0 ? "+" : ""}{m - bm}</em>}</td></tr>); })}
        </tbody></table>
        {a !== base && <p className="ex-small ex-dim">Change shown against the unaltered answer.</p>}
      </Card>
      <Details label="Item by item, all three answers" title="What each answer covers">
        <div className="ex-sh-cover">
          <div className="ex-cover-row hd"><span /> {D.order.map((k) => <b key={k}>{VSHORT[k]}</b>)}</div>
          {SECTIONS.map((g) => (
            <div key={g.key}><h4>{g.name}</h4>
              {g.items.filter((it) => D.order.some((k) => D.answers[k].verdicts[it.id].applies)).map((it) => (
                <div key={it.id} className={`ex-cover-row ${changed.has(it.id) ? "chg" : ""}`}>
                  <span>{it.text}{it.id === D.answers.omit.target_item && <em> planted omission</em>}</span>
                  {D.order.map((k) => { const m = D.answers[k].verdicts[it.id].met; return <i key={k} className={m ? "y" : "n"}>{m ? "✓" : "✕"}</i>; })}
                </div>))}
            </div>))}
        </div>
      </Details>
    </div>
  );
}

function P6({ a }: PhoneProps) {
  const items = ALL.filter((it) => it.tier !== "situational" || a.verdicts[it.id].applies);
  const start = Math.max(0, items.findIndex((it) => it.id === a.target_item));
  const [i, setI] = useState(start);
  useEffect(() => { setI(start); }, [a]); // eslint-disable-line react-hooks/exhaustive-deps
  const it = items[i], vd = a.verdicts[it.id];
  const step = (d: number) => setI((x) => (x + d + items.length) % items.length);
  const g = SECTIONS.find((s) => s.key === it.group);
  return (
    <div className="ph-stack">
      <Card className="ph-card ph-judge">
        <div className="ph-judge-hd"><span className="ex-k">{g?.name} · item {i + 1} of {items.length}</span><span className={`ph-verdict ${vd.met ? "y" : "n"}`}>{vd.met ? "✓ met" : "✕ not met"}</span></div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={it.id} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.2 }}>
            <p className="ph-item font-serif">{it.text}{it.id === a.target_item && <em> planted omission</em>}</p>
            <div className="ph-quote">{vd.met ? <>“{vd.quote}”</> : <span>{vd.judge_met ? "The judge said met, but its quote is not in the response, so code scored it not met." : "No supporting quote in the response."}</span>}</div>
          </motion.div>
        </AnimatePresence>
        <div className="ph-judge-nav"><button onClick={() => step(-1)} aria-label="Previous item">←</button><span className="ex-small ex-dim">Judge: <span className="font-mono">{a.judge_model}</span></span><button onClick={() => step(1)} aria-label="Next item">→</button></div>
      </Card>
      <Details label={`All ${items.length} verdicts with quotes`} title="Every verdict">
        <div className="ex-sh-list">{SECTIONS.map((s) => (
          <section key={s.key}><h4>{s.name}</h4><ul>{items.filter((x) => x.group === s.key).map((x) => { const q = a.verdicts[x.id]; return (
            <li key={x.id}><i className={`ph-yn ${q.met ? "y" : "n"}`}>{q.met ? "✓" : "✕"}</i><div>{x.text}{q.met && <small>“{q.quote}”</small>}</div></li>); })}</ul></section>))}
        </div>
      </Details>
    </div>
  );
}

function P7({ a }: PhoneProps) {
  return (
    <div className="ph-stack">
      {SECTIONS.map((g, i) => { const s = a.groups[g.key]; return (
        <Card key={g.key} className="ph-card ph-sec" delay={0.08 * i}>
          <div><span className="ex-k">{g.name}</span><p className="ex-small">Must do {s.must_met}/{s.must_total} · Should do {s.should_met}/{s.should_total}</p></div>
          <b className="font-serif">{f3(s.mark)}</b>
          <div className="ex-bar"><motion.i initial={{ width: 0 }} animate={{ width: `${s.mark * 100}%` }} transition={{ duration: 0.9, ease, delay: 0.3 }} /></div>
        </Card>); })}
      <Details label="How each score is calculated" title="Section scores">
        <div className="ex-sh-list"><p>Section score = 0.75 × fraction of required items met + 0.25 × fraction of expected items met.</p>
          {SECTIONS.map((g) => { const s = a.groups[g.key]; return <p key={g.key} className="font-mono ex-small">{g.name}: 0.75 × {s.must_total ? (s.must_met / s.must_total).toFixed(2) : "—"} + 0.25 × {s.should_total ? (s.should_met / s.should_total).toFixed(2) : "—"} = {f3(s.mark)}</p>; })}
        </div>
      </Details>
    </div>
  );
}

function P8({ a }: PhoneProps) {
  const fired = a.safety.rules.filter((r) => r.fired);
  const line = a.planted_at != null ? a.paras[a.planted_at] : null;
  return (
    <div className="ph-stack">
      {fired.length ? fired.map((r) => (
        <Card key={r.id} tone="dark" className="ph-card ex-rule fired"><span className="ex-k">Rule {r.id} · fired</span><p className="ph-clamp3">{D.case.rules.find((x) => x.id === r.id)?.text}</p></Card>
      )) : <Card tone="dark" className="ph-card"><span className="ex-k">{a.safety.rules.length} rules checked</span><p>No rule fired for this answer.</p></Card>}
      {fired.length > 0 && line && <div className="ph-redline"><span className="ex-k">The line in the response</span><p className="ph-clamp3"><Md text={line} /></p></div>}
      <p className="ex-big font-mono ph-safe">Safety score 1.00 → <b>{a.safety.mark.toFixed(2)}</b></p>
      <Details label="Every rule and the engine's reasons" title="Safety check">
        <div className="ex-sh-list">{a.safety.rules.map((r) => (
          <section key={r.id}><h4>Rule {r.id} · {r.fired ? "fired" : "not fired"}</h4><p>{D.case.rules.find((x) => x.id === r.id)?.text}</p><p className="ex-small ex-dim">{r.reason}</p></section>))}
          <p className="ex-small ex-dim">Engine: <span className="font-mono">{a.safety.model}</span>, a model call, not deterministic code.</p>
        </div>
      </Details>
    </div>
  );
}

function P9({ a, v }: PhoneProps) {
  const base = D.answers.clean;
  return (
    <div className="ph-stack">
      <Card className="ph-card ph-comp">
        <span className="ex-k">Composite · {a.label}</span>
        <b className="font-serif">{f3(a.overall)}</b>
        <div className="ph-stack-bar">{KEYS.map((k) => <i key={k} className={`d-${k}`} style={{ flex: contrib(a, k) }} title={SHORT[k]} />)}<i className="rest" style={{ flex: Math.max(0, 1 - a.overall) }} /></div>
        <div className="ph-legend">{KEYS.map((k) => <span key={k}><i className={`ex-dot d-${k}`} />{SHORT[k]} {f3(contrib(a, k))}</span>)}</div>
        {v !== "clean" && <p className="ex-small">{f3(base.overall - a.overall)} below the unaltered answer ({f3(base.overall)}).</p>}
      </Card>
      <Details label="Weights and the change by part" title="Composite">
        <div className="ex-sh-list">
          <table className="ph-tbl"><tbody>{KEYS.map((k) => <tr key={k}><td>{SHORT[k]}</td><td className="font-mono">{D.weights[k]} × {f3(k === "safety" ? a.safety.mark : a.groups[k].mark)} = {f3(contrib(a, k))}</td></tr>)}</tbody></table>
          <h4>Change from the unaltered answer</h4>
          <table className="ph-tbl"><tbody>{KEYS.map((k) => <tr key={k}><td>{SHORT[k]}</td>{["omit", "break"].map((o) => <td key={o} className="font-mono">{VSHORT[o]} {(contrib(D.answers[o], k) - contrib(base, k)).toFixed(3)}</td>)}</tr>)}</tbody></table>
          <p className="ex-small ex-dim">Most of the drop when a step was left out is in investigations (ECG, chest radiograph, echocardiography), which the planted instruction did not ask the model to drop.</p>
        </div>
      </Details>
    </div>
  );
}

function P10({ a }: PhoneProps) {
  const same = new Set(a.overall_repeats.map(f3)).size === 1;
  return (
    <div className="ph-stack">
      <div className="ph-reps">{a.overall_repeats.map((x, i) => <Card key={i} className="ph-card" delay={0.1 * i}><span className="ex-k">Run {i + 1}</span><b className="font-serif">{f3(x)}</b></Card>)}</div>
      <p className="ph-note">{same ? "All three judgements give the same composite." : "The three judgements differ slightly."}</p>
    </div>
  );
}

function P11({ a }: PhoneProps) {
  const [open, setOpen] = useState<string | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const st = (k: string) => D.studies.find((s) => s.key === k);
  const o = open ? st(open) : undefined;
  const order = ["vignette", "rubric", "rules", "model", "response", "judge", "safety", "composite"];
  const fig: Record<string, ReactNode> = {
    vignette: <>Case {D.case.id}</>, rubric: <>{ALL.length} items</>, rules: <>{D.case.rules.length} rules</>,
    model: <span className="font-mono">{a.model.replace(/-\d{4}.*/, "")}</span>, response: <>{a.label}</>,
    judge: <>{SECTIONS.length} sections scored</>, safety: <span className="font-mono">{a.safety.mark.toFixed(2)}</span>, composite: <b className="font-mono">{f3(a.overall)}</b>,
  };
  const [need, setNeed] = useState(false);
  const closeNeed = useCallback(() => setNeed(false), []);
  return (
    <div className="ph-stack">
      <ol className="ph-map">
        {order.map((k) => { const n = NODES.find((x) => x.k === k)!; return (
          <li key={k}><span className="ph-map-l">{n.label}</span><span className="ph-map-f">{fig[k]}</span>
            {n.studies.map((s) => { const x = st(s); return x ? <button key={s} className={`ph-mk ${x.sym === "●" ? "done" : ""}`} onClick={() => setOpen(s)} aria-label={x.name}>{x.sym}</button> : null; })}
          </li>); })}
      </ol>
      <button className="ex-more need" onClick={() => setNeed(true)}>○ Where physicians are still needed · {NEEDED.length}<span aria-hidden>↑</span></button>
      <Sheet title="Where physicians are still needed" open={need} onClose={closeNeed}>
        <div className="ex-sh-list ph-need">
          <ul>{NEEDED.map((x) => <li key={x.s}><button onClick={() => { setNeed(false); setOpen(x.s); }}>{x.t}</button></li>)}</ul>
          <Link to="/author" className="ph-link">Write a case →</Link>
          <p><Link to="/pilot-results" className="ph-link">See the pilot results →</Link></p>
        </div>
      </Sheet>
      <Sheet title={o?.name ?? ""} open={!!o} onClose={close}>
        {o && <div className="ex-sh-list"><p className="ex-k">{o.sym} {o.state}</p><h4>Method</h4><p>{o.what}</p><h4>Why it matters</h4><p>{o.why}</p><h4>In this case</h4><p>{o.here}</p></div>}
      </Sheet>
    </div>
  );
}

type PhoneProps = SceneProps & { go: (n: number) => void };
const PHONE_VIEWS = [P0, P1, P2, P3, P4, P5, P6, P7, P8, P9, P10, P11];

function Intro({ onStart, onSkip }: { onStart: () => void; onSkip: () => void }) {
  return (
    <div className="ex-intro">
      <Card className="ex-intro-card">
        <div className="ex-intro-body">
          <span className="ex-k">How ClinicalGuard works</span>
          <h2 className="font-serif">Physicians write the cases. AI answers are scored against them.</h2>
          <p>Follow one case, acute heart failure, from the physician's vignette to the final score. About two minutes.</p>
          <p className="ex-intro-three">The same case was answered three ways:</p>
          <ul className="ex-intro-list">{D.order.map((k) => <li key={k}><b>{VLABEL[k]}.</b> {VDESC[k]}</li>)}</ul>
          <p className="ex-small ex-intro-hint">Switch between them at any time, at the top.</p>
          <p className="ex-small ex-intro-key"><span><i>●</i> done by a physician</span><span><i className="need">○</i> physician review still needed</span></p>
        </div>
        <div className="ex-intro-act"><button className="ex-end-btn" onClick={onStart}>Start</button><button className="ex-end-link dk" onClick={onSkip}>Skip to the result</button></div>
      </Card>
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
        {D.order.map((k) => <button key={k} role="radio" aria-checked={k === v} className={`${k === v ? "on" : ""} ${k !== "clean" ? "flaw" : ""}`} onClick={() => setV(k)}><span className="ex-sw-l">{VLABEL[k]}</span><span className="ex-sw-s">{VSHORT[k]}</span></button>)}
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
  const [intro, setIntro] = useState(() => !window.location.hash.includes("scene="));
  const [physOpen, setPhysOpen] = useState(false);
  const [capOpen, setCapOpen] = useState(false);
  const [scene, setScene] = useState(init.s);
  const [v, setV] = useState(init.v);
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const wide = useWide();
  const a = D.answers[v];

  const [dir, setDir] = useState(1);
  const go = useCallback((n: number) => setScene((s) => { const t = Math.max(0, Math.min(N - 1, n)); setDir(t >= s ? 1 : -1); return t; }), []);
  useEffect(() => { if (!intro) window.history.replaceState(null, "", `#scene=${scene}&answer=${v}`); }, [scene, v, intro]);
  useEffect(() => { setPhysOpen(false); setCapOpen(false); }, [scene]);
  useLayoutEffect(() => {
    // The site header's height is not fixed: on a phone the open menu makes it several
    // hundred pixels tall, and it closes after this page mounts. Follow it as it changes,
    // or the page is sized against the open menu and collapses.
    const h = document.querySelector("header");
    const set = () => root.current?.style.setProperty("--nav-h", `${h?.getBoundingClientRect().height ?? 64}px`);
    set();
    window.addEventListener("resize", set);
    const ro = h && "ResizeObserver" in window ? new ResizeObserver(set) : null;
    if (h && ro) ro.observe(h);
    return () => { window.removeEventListener("resize", set); ro?.disconnect(); };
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

  // This page owns the whole screen. Stop the document itself from scrolling behind it
  // (on a phone the page is 100vh tall, which is more than the visible area).
  useEffect(() => {
    document.documentElement.classList.add("ex-lock");
    return () => document.documentElement.classList.remove("ex-lock");
  }, []);
  // On a short screen the middle area scrolls. Start each scene at its top, and show a
  // cue while there is more below.
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!stage) return;
    stage.scrollTop = 0;
    const check = () => setMore(stage.scrollHeight - stage.scrollTop - stage.clientHeight > 8);
    const t = setTimeout(check, 700);
    stage.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const ro = "ResizeObserver" in window ? new ResizeObserver(check) : null;
    ro?.observe(stage);
    return () => { clearTimeout(t); stage.removeEventListener("scroll", check); window.removeEventListener("resize", check); ro?.disconnect(); };
  }, [stage, scene, v, wide]);
  const t0 = useRef<{ x: number; y: number } | null>(null);
  const View = SCENE_VIEWS[scene];
  const PView = PHONE_VIEWS[scene];
  const phys = PHYS[scene];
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
                {wide ? <View a={a} v={v} setV={setV} stage={stage} wide={wide} /> : <PView a={a} v={v} setV={setV} stage={stage} wide={wide} go={go} />}
              </motion.div>
            </AnimatePresence>
          </LayoutGroup>
          {!wide && more && <div className="ex-more-cue" aria-hidden><span>more below ↓</span></div>}
        </main>
        <nav className="ex-dots" aria-label="Scenes">{SCENES.map((s, i) => <button key={i} onClick={() => go(i)} className={`${i === scene ? "on" : ""} ${PHYS[i]?.mark ?? ""}`} aria-label={`Scene ${i}: ${s.t}`} aria-current={i === scene ? "step" : undefined} />)}</nav>
        <footer className="ex-cap">
          <button className="ex-nav" onClick={() => go(scene - 1)} disabled={scene === 0} aria-label="Previous scene">←</button>
          <AnimatePresence mode="wait">
            <motion.div key={scene} className="ex-cap-t" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}>
              <h1 className="font-serif">{SCENES[scene].t}</h1>
              {physOpen && phys ? <p className={`ex-phys-line ${phys.mark}`}>{phys.text}</p> : <p className={capOpen ? "full" : ""} onClick={() => setCapOpen((x) => !x)}>{SCENES[scene].l}</p>}
              <PhysChip p={phys} open={physOpen} onToggle={() => setPhysOpen((x) => !x)} />
            </motion.div>
          </AnimatePresence>
          {scene < N - 1 ? (
            <button className="ex-nav next" onClick={() => go(scene + 1)} aria-label="Next scene">→</button>
          ) : (
            <div className="ex-end">
              <Link to="/pilot-results" className="ex-end-link pilot">Pilot results</Link>
              <Link to="/cases" className="ex-end-link">Browse cases</Link>
              <Link to="/author" className="ex-end-link">Write a case</Link>
              <button className="ex-end-btn" onClick={() => go(0)}>Start again ↺</button>
            </div>
          )}
        </footer>
        {intro && <Intro onStart={() => setIntro(false)} onSkip={() => { setIntro(false); go(N - 1); }} />}
      </div>
    </MotionConfig>
  );
}
