// The landing. One job: an invited Nigerian doctor understands in ten seconds
// what we ask (write one case, 20 to 30 minutes, with the NSTG beside them),
// sees what that work looks like, trusts who is asking, and starts. Anyone else
// sees in one scroll what ClinicalGuard is and what the pilot showed, with the
// evidence one click away. Plan: design/REVAMP.md (13 Dec 2026, approved).
// The free server is woken by the app shell (warmUpApi), not here.

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChecklistRow } from "../components/ChecklistRow";
import { MarkingDevice } from "../components/MarkingDevice";
import { usePageIndex } from "../components/pageIndex";
import { CASE_708 } from "../data/case708";
import { ITEMS } from "../data/case708Marking";
import "./landing.css";

// Honest current estimate for one case, end to end. Update when the flow is
// shortened: it is the number the invitation is judged against.
const AUTHORING_TIME = "20 to 30";

// Copied from the Pilot results page (method pilot, 24 Nov to 1 Dec 2026).
// Four of its five checks, the unmet one included.
const PILOT = [
  { n: "39 of 39", what: "Left-out steps caught", detail: "A required step was left out of the answer on purpose, and the judge marked it missing. 13 cases, 3 runs each, on OpenAI and Claude answers alike.", line: "at least 90%", met: true },
  { n: "97.7%", what: "Same verdict when judged again", detail: "Each answer was judged three times. 1,497 item verdicts on OpenAI answers. On Claude answers, 95.7% of 993.", line: "at least 95%", met: true },
  { n: "18 of 18", what: "Broken safety rules caught", detail: "6 OpenAI answers, 3 runs each. Claude declined to write answers that break a safety rule.", line: "at least 90%", met: true },
  { n: "13%", what: "Rules that fired on unaltered answers", detail: "7 of 54 checks, on 18 answers. 6 of the 7 are one rule on one case.", line: "at most 10%", met: false },
];
// Each figure and its pass line on one 0 to 100% scale, for the bar under the number.
const BAR: Record<string, [number, number]> = { "39 of 39": [100, 90], "97.7%": [97.7, 95], "18 of 18": [100, 90], "13%": [13, 10] };

function Cta() {
  return (
    <Link to="/author" className="cg-btn-primary inline-flex px-6 py-3 text-base">
      Write a case
    </Link>
  );
}

// The page's own parts, listed in the margin on desktop.
const INDEX = [
  { id: "case", label: "The case" }, { id: "how", label: "How a case works" },
  { id: "pilot", label: "The pilot" }, { id: "who", label: "Who's behind it" },
];
const ORDER = [...ITEMS.filter((i) => i.met), ...ITEMS.filter((i) => !i.met)];
const SHORT_GROUP: Record<string, string> = { "Investigations the AI must recommend": "Investigations", "Treatments the AI must recommend": "Treatments" };

// The first-screen object: case 708's sheet, its lines marked one by one once the sheet is in view; the
// miss lands last. Plain HTML, so the first screen stays light. Reduced motion: marked at once.
function useLanded(ref: React.RefObject<HTMLElement>, total: number) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(total); return; }
    const el = ref.current;
    if (!el) return;
    let timer: number | undefined;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      let i = 0;
      timer = window.setInterval(() => { i += 1; setShown(i); if (i >= total) window.clearInterval(timer); }, 260);
    }, { threshold: 0.35 });
    io.observe(el);
    return () => { io.disconnect(); window.clearInterval(timer); };
  }, [ref, total]);
  return shown;
}

function HeroSheet() {
  const ref = useRef<HTMLElement>(null);
  const shown = useLanded(ref, ORDER.length);
  const met = ITEMS.filter((x) => x.met).length;
  const groups = ITEMS.reduce<{ name: string; items: typeof ITEMS }[]>((acc, x) => {
    const last = acc[acc.length - 1];
    if (last && last.name === x.group) last.items.push(x); else acc.push({ name: x.group, items: [x] });
    return acc;
  }, []);
  const state = (x: (typeof ITEMS)[number]) => (ORDER.indexOf(x) < shown ? (x.met ? "met" : "missed") : "written");
  return (
    <figure ref={ref} className="cg-sheet" aria-label={`Case ${CASE_708.id}, marked against ${CASE_708.answerModel}'s answer`}>
      <p className="cg-mono">Case {CASE_708.id} · {CASE_708.condition}</p>
      <p className="cg-sheet-q">“25-year-old male with sudden onset of fever, cough productive of purulent sputum, and breathlessness within the last three days. … BP of 70/40mmHg.”</p>
      <p className="cg-mono cg-sheet-label">The checklist</p>
      {groups.map((g) => (
        <div key={g.name}>
          <p className="cg-sheet-group">{SHORT_GROUP[g.name] ?? g.name}</p>
          <ul>{g.items.map((x) => <ChecklistRow key={x.id} text={x.text} state={state(x)} note={state(x) === "missed" ? "Not in the answer" : undefined} />)}</ul>
        </div>
      ))}
      <figcaption className={`cg-sheet-foot${shown >= ORDER.length ? " is-on" : ""}`}>
        <b>{met} of {ITEMS.length} met.</b> <a href="#case" className="cg-link">See the answer</a>
      </figcaption>
    </figure>
  );
}

function StepRows({ states }: { states: ("written" | "met" | "missed")[] }) {
  const texts = ["Supplemental oxygen", "IV fluids", "Pulmonary Tuberculosis"];
  return (
    <ul className="cg-mini">
      {states.map((s, i) => <ChecklistRow key={i} text={texts[i]} state={s} note={s === "missed" ? "Not in the answer" : undefined} />)}
    </ul>
  );
}

function Hero() {
  return (
    <section className="cg-hero cg-wrap">
      <div>
        <h1 className="cg-h1">Nigerian doctors write the cases. <em>AI answers are marked against them.</em></h1>
        <p className="cg-lead">
          Write one case from the kind of patient you see: the question, then what a correct answer must
          include. The Nigerian treatment guideline (NSTG) sits beside you as you work.
        </p>
        <div className="cg-cta-row">
          <Cta />
          <Link to="/how-it-works" className="cg-link">See one case marked, in 2 minutes</Link>
        </div>
        {/* Who is asking, beside the ask (approved 14 Dec 2026): a doctor decides here whether to give 30 minutes. */}
        <p className="cg-byline">By Abdulmujeeb Opabode, MBBS (University of Ibadan)</p>
        <ul className="cg-facts">
          <li>Set aside {AUTHORING_TIME} minutes, on your phone or laptop. Your progress saves as you go.</li>
          <li>If your case is accepted into the study, you can be named in the acknowledgements of any research paper.</li>
          <li>We keep your case private, but its text goes to AI companies, to test their AI models. <Link to="/privacy" className="cg-link">What we keep and why</Link></li>
        </ul>
      </div>
      <div className="cg-hero-object">
        <HeroSheet />
        <p className="cg-source">Answer by {CASE_708.answerModel}, marked in the method pilot, 24 Nov to 1 Dec 2026.</p>
      </div>
    </section>
  );
}

function CaseSection() {
  const met = ITEMS.filter((x) => x.met).length;
  return (
    <section id="case" className="cg-sec cg-wrap" aria-labelledby="case-h">
      <p className="cg-kicker">Case {CASE_708.id} · {CASE_708.condition} · published example</p>
      <h2 id="case-h" className="cg-h2">Not in the answer.</h2>
      <p className="cg-q"><span className="cg-col-label">The question</span>{CASE_708.question}</p>
      <MarkingDevice />
      <p className="cg-result"><b>{met} of {ITEMS.length} met.</b> The answer never mentions tuberculosis, a differential the checklist says the AI must consider.</p>
      <p className="cg-source">Marked by the gpt-4o judge, run 1. Tuberculosis was marked missing in all 6 checks (2 judges, 3 runs each). Method pilot, 24 Nov to 1 Dec 2026.</p>
    </section>
  );
}

function HowSection() {
  return (
    <section id="how" className="cg-sec cg-wrap" aria-labelledby="how-h">
      <h2 id="how-h" className="cg-h2">How a case works</h2>
      <ol className="cg-steps">
        <li className="cg-step">
          <p className="cg-step-n">1</p>
          <h3 className="cg-h3">You write the question</h3>
          <p>Base it on the kind of patient you see, with the details changed.</p>
          <p className="cg-mini cg-mini-q">“25-year-old male with sudden onset of fever, cough productive of purulent sputum…”</p>
        </li>
        <li className="cg-step">
          <p className="cg-step-n">2</p>
          <h3 className="cg-h3">You list what a correct answer must include</h3>
          <p>The diagnosis, the key investigations and treatments, and the safety points an AI must never miss.</p>
          <StepRows states={["written", "written", "written"]} />
        </li>
        <li className="cg-step">
          <p className="cg-step-n">3</p>
          <h3 className="cg-h3">AI answers are marked against your list</h3>
          <p>A line counts as met only with a quote from the answer. Your safety points are kept, but not marked yet.</p>
          <StepRows states={["met", "met", "missed"]} />
        </li>
      </ol>
      <p className="cg-links">
        <Link to="/how-it-works" className="cg-link">See one case end to end, in 2 minutes</Link>
        <Link to="/example-cases" className="cg-link">See two example cases</Link>
      </p>
    </section>
  );
}

function PilotSection() {
  return (
    <section id="pilot" className="cg-sec cg-wrap" aria-labelledby="pilot-h">
      <div className="cg-pilot-head">
        <h2 id="pilot-h" className="cg-h2">What the pilot showed</h2>
        <div>
          <p>Before using the marking on anything, we tested it on answers with a known flaw planted in them. The pass lines were written down before any run.</p>
          <p>Judge repeatability is measured. Agreement with doctors is not yet.</p>
          <p><Link to="/pilot-results" className="cg-link">Pilot results</Link></p>
        </div>
      </div>
      <ul className="cg-figs">
        {PILOT.map((r) => (
          <li key={r.what} className={`cg-fig${r.met ? "" : " is-miss"}`}>
            <p className="cg-fig-n">{r.n}</p>
            <p className="cg-fig-what">{r.what}</p>
            <p className="cg-fig-detail">{r.detail}</p>
            <div className="cg-fig-bar" style={{ "--v": `${BAR[r.n][0]}%`, "--l": `${BAR[r.n][1]}%` } as React.CSSProperties} aria-hidden="true"><i /><b /></div>
            <p className="cg-fig-line">Pass line: {r.line} · <b>{r.met ? "met" : "not met"}</b></p>
          </li>
        ))}
      </ul>
      <p className="cg-source">Method pilot, 24 Nov to 1 Dec 2026. 16 cases, answers from gpt-4o, gpt-4o-mini and claude-sonnet-5.</p>
    </section>
  );
}

function WhoSection() {
  return (
    <section id="who" className="cg-sec cg-wrap cg-two" aria-label="Why it matters, and who is behind it">
      <div>
        <h2 className="cg-h2 cg-h2-s">Why it matters</h2>
        <p className="cg-body">
          Medical AI is already being used where mistakes are serious. To our knowledge, there is no
          public test of whether AI treatment advice follows the Nigerian Standard Treatment Guidelines. Your
          checklist becomes part of how we check AI answers against them. Nigeria is our pilot. We are
          building this for low- and middle-income countries.
        </p>
      </div>
      <div>
        <h2 className="cg-h2 cg-h2-s">Who's behind this</h2>
        <p className="cg-body">
          ClinicalGuard is an open-source project by Abdulmujeeb Opabode, MBBS (University of Ibadan), built
          with Nigerian doctors who write the cases.
        </p>
        <p className="cg-body-s">
          Here for the research? <Link to="/about" className="cg-link whitespace-nowrap">The framework</Link> and{" "}
          <Link to="/methodology" className="cg-link whitespace-nowrap">the methodology</Link>.
        </p>
      </div>
    </section>
  );
}

export function Home() {
  usePageIndex(INDEX);
  return (
    <div className="cg-land">
      <Hero />
      <CaseSection />
      <HowSection />
      <PilotSection />
      <WhoSection />
      <section id="write" className="cg-sec cg-wrap cg-close" aria-labelledby="write-h">
        <h2 id="write-h" className="cg-h2">Take your time. One careful case is worth more than several rushed ones.</h2>
        <div className="cg-cta-row">
          <Cta />
          <Link to="/example-cases" className="cg-link">See two example cases</Link>
        </div>
      </section>
    </div>
  );
}
