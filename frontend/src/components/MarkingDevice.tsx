import { useEffect, useRef, useState } from "react";
import { ANSWER, ANSWER_WORDS, ITEMS } from "../data/case708Marking";
import type { Block, MarkItem, Seg } from "../data/case708Marking";

// The marking device (design/CHARTER.md): case 708's checklist beside gpt-4o's unaltered answer. Each met
// line draws a thread to the quote the judge cited; the missed line searches the whole answer, finds
// nothing and turns red. Desktop draws threads in an SVG layer; phones show each quote under its line and
// fold the answer. Reduced motion: the final state at once.
const ORDER: MarkItem[] = [...ITEMS.filter((i) => i.met), ...ITEMS.filter((i) => !i.met)]; // the miss is the last beat
const GROUPS = ITEMS.reduce<{ name: string; items: MarkItem[] }[]>((acc, it) => {
  const last = acc[acc.length - 1];
  if (last && last.name === it.group) last.items.push(it); else acc.push({ name: it.group, items: [it] });
  return acc;
}, []);
const MET = ITEMS.filter((i) => i.met).length;
const NS = "http://www.w3.org/2000/svg";
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wideQuery = "(min-width: 1024px)";

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(wideQuery).matches);
  useEffect(() => {
    const mq = window.matchMedia(wideQuery);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

// Curve inside the gutter, then straight to the answer's edge (a run through the text would read as a
// strike-through). A miss stops halfway across the gutter.
function threadPath(r: DOMRect, end: DOMRect, mark: DOMRect | null, gx: number) {
  const x1 = end.right - r.left, y1 = end.top + end.height / 2 - r.top;
  if (!mark) return `M ${x1} ${y1} L ${x1 + (gx - x1) * 0.55} ${y1}`;
  const y2 = mark.top + mark.height / 2 - r.top, dx = (gx - x1) * 0.55;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${gx - dx} ${y2}, ${gx} ${y2} L ${gx + 12} ${y2}`;
}

function drawThreads(root: HTMLElement, svg: SVGSVGElement, ans: HTMLElement, items: MarkItem[], animateLast: boolean) {
  svg.replaceChildren();
  if (getComputedStyle(svg).display === "none") return;
  const r = root.getBoundingClientRect();
  svg.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
  const gx = ans.getBoundingClientRect().left - r.left - 16;
  items.forEach((it, i) => {
    const end = root.querySelector(`[data-id="${it.id}"] .cg-ck-end`);
    if (!end) return;
    const mark = ans.querySelector(`mark[data-q="${it.id}"]`);
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", threadPath(r, end.getBoundingClientRect(), mark ? mark.getClientRects()[0] ?? null : null, gx));
    p.setAttribute("class", `cg-thread ${it.met ? "is-met" : "is-missed"}`);
    svg.appendChild(p);
    if (animateLast && i === items.length - 1 && !it.met) {
      p.style.opacity = "0"; p.getBoundingClientRect();
      p.style.transition = "opacity 180ms var(--cg-ease-out)"; p.style.opacity = "1";
    } else if (animateLast && i === items.length - 1) {
      const len = p.getTotalLength();
      p.style.strokeDasharray = `${len}`; p.style.strokeDashoffset = `${len}`;
      p.getBoundingClientRect();
      p.style.transition = "stroke-dashoffset 420ms var(--cg-ease-move)"; p.style.strokeDashoffset = "0";
    }
  });
}

function Segs({ s, on }: { s: Seg[]; on: Set<string> }) {
  return <>{s.map((g, i) => (typeof g === "string" ? g : <mark key={i} data-q={g.q} className={on.has(g.q) ? "on" : ""}>{g.t}</mark>))}</>;
}

function List({ items, level, on }: { items: Block[]; level: number; on: Set<string> }) {
  const out = [];
  for (let i = 0; i < items.length;) {
    let j = i + 1;
    while (j < items.length && (items[j].d ?? 1) > level) j++;
    const kids = items.slice(i + 1, j);
    out.push(<li key={i}><Segs s={items[i].s} on={on} />{kids.length > 0 && <List items={kids} level={level + 1} on={on} />}</li>);
    i = j;
  }
  return <ul>{out}</ul>;
}

function Answer({ on }: { on: Set<string> }) {
  const out = [];
  for (let i = 0; i < ANSWER.length;) {
    const b = ANSWER[i];
    if (b.k === "li") {
      let j = i;
      while (j < ANSWER.length && ANSWER[j].k === "li") j++;
      out.push(<List key={i} items={ANSWER.slice(i, j)} level={1} on={on} />);
      i = j; continue;
    }
    out.push(b.k === "h" ? <h4 key={i}><Segs s={b.s} on={on} /></h4> : <p key={i} className={b.k === "sub" ? "sub" : undefined}><Segs s={b.s} on={on} /></p>);
    i += 1;
  }
  return <>{out}</>;
}

function Line({ it, state }: { it: MarkItem; state: "" | "is-met" | "is-missed" | "is-scanning" }) {
  const marked = state === "is-met" || state === "is-missed";
  return (
    <li className={`cg-ck-line ${state}`} data-id={it.id}>
      <span className="cg-ck-box" aria-hidden="true" />
      <span>
        <span className="cg-ck-label">{it.text}</span>
        {marked && <span className="sr-only"> {it.met ? "Met." : "Not met."}</span>}
        {state === "is-missed" && <span className="cg-ck-note">Not in the answer</span>}
        {marked && <span className="cg-ck-quote">{it.met ? `“${it.quote}”` : "Searched the whole answer: not found."}</span>}
      </span>
      <span className="cg-ck-end" aria-hidden="true" />
    </li>
  );
}

// Met lines land 300 ms apart; the miss searches for 1400 ms (desktop scan) or 1100 ms (phone pulse).
function useMarking(rootRef: React.RefObject<HTMLElement>, wide: boolean) {
  const [done, setDone] = useState(0);
  const [scanning, setScanning] = useState<string | null>(null);
  const wideRef = useRef(wide); wideRef.current = wide;
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (reduced()) { setDone(ORDER.length); return; }
    let cancelled = false;
    const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
    const run = async () => {
      await sleep(350);
      for (let i = 0; i < ORDER.length && !cancelled; i++) {
        if (!ORDER[i].met) { setScanning(ORDER[i].id); await sleep(wideRef.current ? 1450 : 1100); setScanning(null); }
        if (cancelled) return;
        setDone(i + 1);
        await sleep(300);
      }
    };
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); void run(); } }, { rootMargin: "0px 0px -30% 0px" });
    io.observe(root);
    return () => { cancelled = true; io.disconnect(); };
  }, [rootRef]);
  return { done, scanning };
}

export function MarkingDevice() {
  const wide = useWide();
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const ansRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const { done, scanning } = useMarking(rootRef, wide);
  const marked = ORDER.slice(0, done);
  const on = new Set(marked.filter((i) => i.met).map((i) => i.id));
  const doneRef = useRef(done); doneRef.current = done;

  useEffect(() => { // the newest thread draws itself; the others are redrawn in place
    if (rootRef.current && svgRef.current && ansRef.current) drawThreads(rootRef.current, svgRef.current, ansRef.current, ORDER.slice(0, done), true);
  }, [done, wide]);
  useEffect(() => {
    const redraw = () => { if (rootRef.current && svgRef.current && ansRef.current) drawThreads(rootRef.current, svgRef.current, ansRef.current, ORDER.slice(0, doneRef.current), false); };
    window.addEventListener("resize", redraw);
    void document.fonts?.ready.then(redraw);
    return () => window.removeEventListener("resize", redraw);
  }, []);
  useEffect(() => { // the scan bar sweeps the whole answer while the miss is searched
    const scan = scanRef.current, ans = ansRef.current;
    if (!scanning || !wide || !scan || !ans) return;
    scan.style.transition = "none"; scan.style.transform = "translateY(0)"; scan.getBoundingClientRect();
    scan.style.transition = "transform 1400ms var(--cg-ease-move)";
    scan.style.transform = `translateY(${ans.scrollHeight - scan.offsetHeight}px)`;
  }, [scanning, wide]);

  const stateOf = (it: MarkItem) => (scanning === it.id ? "is-scanning" : marked.includes(it) ? (it.met ? "is-met" : "is-missed") : "") as "" | "is-met" | "is-missed" | "is-scanning";
  const answer = <div className="cg-ans" ref={ansRef}><div className="cg-scan" ref={scanRef} aria-hidden="true" /><Answer on={on} /></div>;
  const label = <>gpt-4o's answer, word for word <span>{ANSWER_WORDS} words</span></>;

  return (
    <div className={`cg-device${scanning && wide ? " is-scanning" : ""}${done === ORDER.length ? " is-done" : ""}`} ref={rootRef} data-device="marking">
      <svg className="cg-threads" ref={svgRef} aria-hidden="true" />
      <div>
        <p className="cg-col-label">The checklist <span>nine lines</span></p>
        {GROUPS.map((g) => (
          <div key={g.name}>
            <p className="cg-ck-group">{g.name}</p>
            <ul className="cg-ck-list">{g.items.map((it) => <Line key={it.id} it={it} state={stateOf(it)} />)}</ul>
          </div>
        ))}
      </div>
      {wide
        ? <div><p className="cg-col-label">{label}</p>{answer}</div>
        : <details className="cg-ans-fold"><summary className="cg-col-label">{label}</summary>{answer}</details>}
      <p className="sr-only" aria-live="polite">{done === ORDER.length ? `${MET} of ${ITEMS.length} met. Pulmonary Tuberculosis is not in the answer.` : ""}</p>
    </div>
  );
}
